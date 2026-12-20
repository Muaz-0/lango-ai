import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Mastery, Profile, Session } from './types';
import { dropAllRecordings, dropRecording } from './audioStore';
import { mistakeTotal } from './analysis';
import { deviceLang, setCurrentLang, type Lang, isLang } from './i18n';

const KEY = 'lango:v1';

type Data = { profile: Profile | null; sessions: Session[]; lang?: Lang | null; mastery?: Mastery[] };

type Store = Omit<Data, 'lang' | 'mastery'> & {
  /** Correction journeys, one per session, newest first. Mastered ones make up the practice library. */
  mastery: Mastery[];
  /** Creates or changes the journey of a session, always on top of the latest saved state. */
  saveMastery: (sessionId: string, fn: (m: Mastery | undefined) => Mastery | null) => void;
  /** Replaces everything (used when signing in merges data from another device). */
  replaceData: (d: { profile: Profile | null; sessions: Session[]; mastery: Mastery[] }) => void;
  ready: boolean;
  /** The interface language: the saved choice, otherwise the device language. */
  lang: Lang;
  setLang: (l: Lang) => void;
  saveProfile: (p: Profile) => Promise<void>;
  /** Changes some profile fields on top of the latest saved profile, so two changes close together never undo each other. */
  patchProfile: (patch: Partial<Profile> | ((p: Profile) => Partial<Profile>)) => void;
  addSession: (s: Session) => Promise<void>;
  /** Changes some fields of a saved session, on top of the latest saved state. */
  updateSession: (id: string, patch: Partial<Session>) => Promise<void>;
  removeSession: (id: string) => Promise<void>;
  resetAll: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({ profile: null, sessions: [] });
  const [ready, setReady] = useState(false);
  const [detected] = useState<Lang>(() => deviceLang());

  useEffect(() => {
    // Some embedded frames block storage. Start fresh instead of getting stuck.
    let read: Promise<string | null>;
    try {
      read = AsyncStorage.getItem(KEY);
    } catch {
      read = Promise.resolve(null);
    }
    read
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        setData({
          profile: parsed.profile ?? null,
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
          lang: isLang(parsed.lang) ? parsed.lang : null,
          mastery: Array.isArray(parsed.mastery) ? parsed.mastery : [],
        });
      })
      .catch(() => {})
      .finally(() => setReady(true));
    // Web only: a frame that blocks storage can leave the read hanging. On phones, always wait for the real data.
    if (Platform.OS !== 'web') return;
    const t = setTimeout(() => setReady(true), 2500);
    return () => clearTimeout(t);
  }, []);

  // Always build on the latest state, so two saves in a row (profile, then a session) never undo each other.
  const update = useCallback((fn: (d: Data) => Data) => {
    setData((prev) => {
      const next = fn(prev);
      try {
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      } catch {}
      return next;
    });
  }, []);

  const lang: Lang = data.lang ?? detected;
  // Keep the module-level language in step before children render, so tr() is always right.
  setCurrentLang(lang);

  const value = useMemo<Store>(
    () => ({
      profile: data.profile,
      sessions: data.sessions,
      mastery: data.mastery || [],
      ready,
      lang,
      setLang: (l) => update((d) => ({ ...d, lang: l })),
      saveProfile: async (p) => update((d) => ({ ...d, profile: { ...p, updatedAt: Date.now() } })),
      patchProfile: (patch) => update((d) => (d.profile ? { ...d, profile: { ...d.profile, ...(typeof patch === 'function' ? patch(d.profile) : patch), updatedAt: Date.now() } } : d)),
      saveMastery: (sessionId, fn) => update((d) => {
        const list = d.mastery || [];
        const old = list.find((m) => m.sessionId === sessionId);
        const next = fn(old);
        if (!next) return { ...d, mastery: list.filter((m) => m.sessionId !== sessionId) };
        return { ...d, mastery: [{ ...next, updatedAt: Date.now() }, ...list.filter((m) => m.sessionId !== sessionId)] };
      }),
      replaceData: (n) => update((d) => ({ ...d, profile: n.profile, sessions: n.sessions, mastery: n.mastery })),
      addSession: async (s) => update((d) => ({ ...d, sessions: [s, ...d.sessions.filter((x) => x.id !== s.id)].slice(0, 300) })),
      updateSession: async (id, patch) => update((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)) })),
      removeSession: async (id) => update((d) => {
        const gone = d.sessions.find((s) => s.id === id);
        // The practice library keeps its own copy of the paragraph and needs the original recording.
        const inLibrary = (d.mastery || []).some((m) => m.sessionId === id && m.status === 'mastered');
        if (gone?.audio && !inLibrary) dropRecording(gone.audio);
        const mastery = inLibrary ? d.mastery : (d.mastery || []).filter((m) => {
          if (m.sessionId !== id) return true;
          m.items.forEach((it) => dropRecording(it.audio));
          return false;
        });
        return { ...d, sessions: d.sessions.filter((s) => s.id !== id), mastery };
      }),
      resetAll: async () => {
        try { await AsyncStorage.removeItem(KEY); } catch {}
        await dropAllRecordings();
        // Keep the chosen language after erasing.
        setData((d) => {
          const next = { profile: null, sessions: [], mastery: [], lang: d.lang ?? null };
          if (next.lang) AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
          return next;
        });
      },
    }),
    [data, ready, update, lang],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

/** The learner's own practice. Samples are only there to show how coaching works, so they never count. */
export const ownSessions = (sessions: Session[]) => sessions.filter((s) => s.source !== 'sample');

export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export function useStats() {
  const { sessions: all } = useStore();
  const sessions = useMemo(() => ownSessions(all), [all]);
  // "Today" moves on at midnight and when the app comes back, so the numbers never stay on yesterday.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setNow(Date.now()); });
    const midnight = new Date(now);
    midnight.setHours(24, 0, 5, 0);
    const timer = setTimeout(() => setNow(Date.now()), Math.min(midnight.getTime() - now, 2 ** 31 - 1));
    return () => { sub.remove(); clearTimeout(timer); };
  }, [now]);
  return useMemo(() => {
    // A session saved just now always counts as today.
    const at = Math.max(now, sessions[0]?.createdAt || 0);
    const today = dayKey(at);
    const todays = sessions.filter((s) => dayKey(s.createdAt) === today);
    const sum = (arr: Session[], f: (s: Session) => number) => arr.reduce((a, s) => a + f(s), 0);
    const avg = (arr: Session[]) => (arr.length ? Math.round((sum(arr, (s) => s.analysis.overall) / arr.length) * 10) / 10 : 0);

    const todayMistakes = {
      fillers: sum(todays, (s) => mistakeTotal(s.analysis).fillers),
      grammar: sum(todays, (s) => s.analysis.grammar.length),
      pronunciation: sum(todays, (s) => s.analysis.pronunciation.length),
      vocabulary: sum(todays, (s) => s.analysis.vocabulary.length),
    };

    const week: { label: string; day: number; words: number; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(at);
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const k = dayKey(d.getTime());
      week.push({
        label: 'SMTWTFS'[d.getDay()],
        day: d.getDay(),
        words: sum(sessions.filter((s) => dayKey(s.createdAt) === k), (s) => s.wordCount),
        isToday: i === 0,
      });
    }

    // Consecutive days with at least one session, counting back from today (or yesterday).
    const days = new Set(sessions.map((s) => dayKey(s.createdAt)));
    let streak = 0;
    const cursor = new Date(at);
    if (!days.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
    while (days.has(dayKey(cursor.getTime()))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }

    const allMistakes = sum(sessions, (s) => mistakeTotal(s.analysis).all);
    const first = sessions.length ? sessions[sessions.length - 1].analysis.overall : 0;
    const recent = sessions.slice(0, 3);

    return {
      today: { words: sum(todays, (s) => s.wordCount), sessions: todays.length, avg: avg(todays), mistakes: todayMistakes, totalMistakes: todayMistakes.fillers + todayMistakes.grammar + todayMistakes.pronunciation },
      week,
      streak,
      all: { words: sum(sessions, (s) => s.wordCount), sessions: sessions.length, avg: avg(sessions), mistakes: allMistakes },
      improvement: sessions.length >= 2 ? Math.round((avg(recent) - first) * 10) / 10 : null,
    };
  }, [sessions, now]);
}
