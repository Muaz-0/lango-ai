import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ownSessions } from './sessionCount';
import { ActivityIndicator, AppState, Platform, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Learning, Mastery, Profile, Session, SkillAttempt, Translated } from './types';
import { buildLearning, droppedAudio, emptyLearning, forgetSession, ingest, mergeLearning, needsBuild, recordAttempt, setConfident, setPlanned, setWhy } from './skills';
import { dropAllRecordings, dropRecording } from './audioStore';
import { recordingUsers, withoutRecordings } from './forget';
import { clearCalendar } from './calendarStore';
import { forgetKey } from './googleCalendar';
import { mistakeTotal } from './analysis';
import { deviceLang, hasDict, loadDictWithin, setCurrentLang, setNativeLang, type Lang, isLang } from './i18n';

const KEY = 'lango:v1';

type Data = { profile: Profile | null; sessions: Session[]; lang?: Lang | null; mastery?: Mastery[]; learning?: Learning };

// Saving is asynchronous. These let a screen wait for the latest save and learn whether it worked.
const io = { asked: 0, ran: 0, last: Promise.resolve(true) as Promise<boolean> };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Store = Omit<Data, 'lang' | 'mastery' | 'learning'> & {
  /** The learning profile: recurring mistakes and the practice done on them. */
  learning: Learning;
  /** Saves one practice answer on its learning target. */
  recordSkill: (skillId: string, attempt: SkillAttempt) => void;
  /** The learner says they feel confident about a target. */
  markConfident: (skillId: string) => void;
  /** Adds mistakes to the training plan, or takes them out. */
  planSkills: (ids: string[], on: boolean) => void;
  /** Keeps a target's explanation, so it is asked for only once. */
  keepWhy: (skillId: string, why: Translated) => void;
  /** Waits for the latest change to be written, reads it back, and says whether `check` holds on what is really stored. */
  verifySaved: (check: (d: { mastery: Mastery[]; learning: Learning }) => boolean) => Promise<boolean>;
  /** Correction journeys, one per session, newest first. Mastered ones make up the practice library. */
  mastery: Mastery[];
  /** Creates or changes the journey of a session, always on top of the latest saved state. */
  saveMastery: (sessionId: string, fn: (m: Mastery | undefined) => Mastery | null) => void;
  /** Replaces everything (used when signing in merges data from another device). */
  replaceData: (d: { profile: Profile | null; sessions: Session[]; mastery: Mastery[]; learning?: Learning }) => void;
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
  /** Deletes one session's recording and keeps its transcript and feedback. A library paragraph that plays the same file loses it too. */
  removeRecording: (id: string) => Promise<void>;
  /** Deletes every recording on this device and keeps all text, scores and practice results. */
  removeAllRecordings: () => Promise<void>;
  resetAll: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);
const EMPTY: Learning = emptyLearning();

/** Reading old sessions into the learning profile must never stop the account from loading. */
function safeBuild(sessions: Session[], base: Learning): Learning {
  try {
    return buildLearning(sessions, base);
  } catch {
    return base;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({ profile: null, sessions: [] });
  const [ready, setReady] = useState(false);
  const [detected] = useState<Lang>(() => deviceLang());

  // Always build on the latest state, so two saves in a row (profile, then a session) never undo each other.
  const update = useCallback((fn: (d: Data) => Data) => {
    io.asked++;
    setData((prev) => {
      const next = fn(prev);
      io.ran++;
      try {
        io.last = AsyncStorage.setItem(KEY, JSON.stringify(next)).then(() => true, () => false);
      } catch {
        io.last = Promise.resolve(false);
      }
      return next;
    });
  }, []);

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
        const sessions: Session[] = Array.isArray(parsed.sessions) ? parsed.sessions : [];
        const had = parsed.learning?.v === 1 && Array.isArray(parsed.learning.skills);
        const learning: Learning = had ? parsed.learning : emptyLearning();
        setData({
          profile: parsed.profile ?? null,
          sessions,
          lang: isLang(parsed.lang) ? parsed.lang : null,
          mastery: Array.isArray(parsed.mastery) ? parsed.mastery : [],
          learning,
        });
        // People who used Lango before the learning profile existed get it built once from their history.
        // It runs just after the first screen is shown, so a long history never delays opening the app.
        if (needsBuild(sessions, learning)) {
          setTimeout(() => update((d) => {
            const built = safeBuild(d.sessions, d.learning || EMPTY);
            return built === d.learning ? d : { ...d, learning: built };
          }), 60);
        }
      })
      .catch(() => {})
      .finally(() => setReady(true));
    // Web only: a frame that blocks storage can leave the read hanging. On phones, always wait for the real data.
    if (Platform.OS !== 'web') return;
    const t = setTimeout(() => setReady(true), 2500);
    return () => clearTimeout(t);
  }, [update]);

  const lang: Lang = data.lang ?? detected;
  // The text of every language but English loads on demand (see i18n.ts). Until it is here the screens wait,
  // so nothing flashes in English. If it cannot load (offline), the app shows English instead of waiting.
  const [, setDictV] = useState(0);
  const [dictFailed, setDictFailed] = useState<Lang | null>(null);
  const langAsk = React.useRef(0);
  const dictOk = hasDict(lang) || dictFailed === lang;
  useEffect(() => {
    if (hasDict(lang)) return;
    let live = true;
    loadDictWithin(lang).then(() => { if (live) setDictV((v) => v + 1); }, () => { if (live) setDictFailed(lang); });
    return () => { live = false; };
  }, [lang]);
  // Keep the module-level language in step before children render, so tr() is always right.
  setCurrentLang(lang);
  setNativeLang(data.profile?.native ?? null);

  const value = useMemo<Store>(
    () => ({
      profile: data.profile,
      sessions: data.sessions,
      mastery: data.mastery || [],
      learning: data.learning || EMPTY,
      recordSkill: (skillId, attempt) => update((d) => {
        const before = d.learning || EMPTY;
        const learning = recordAttempt(before, skillId, attempt);
        // Older practice recordings make room for new ones; their text stays.
        droppedAudio(before, learning).forEach((ref) => dropRecording(ref));
        return learning === before ? d : { ...d, learning };
      }),
      markConfident: (skillId) => update((d) => ({ ...d, learning: setConfident(d.learning || EMPTY, skillId) })),
      planSkills: (ids, on) => update((d) => ({ ...d, learning: setPlanned(d.learning || EMPTY, ids, on) })),
      keepWhy: (skillId, why) => update((d) => ({ ...d, learning: setWhy(d.learning || EMPTY, skillId, why) })),
      verifySaved: async (check) => {
        const want = io.asked;
        for (let i = 0; i < 40 && io.ran < want; i++) await pause(25);
        if (!(await io.last)) return false;
        try {
          const raw = await AsyncStorage.getItem(KEY);
          const d = raw ? JSON.parse(raw) : null;
          return !!d && check({ mastery: Array.isArray(d.mastery) ? d.mastery : [], learning: d.learning?.v === 1 ? d.learning : EMPTY });
        } catch {
          return false;
        }
      },
      ready,
      lang,
      // Load the new language first, so the screens never go blank while switching.
      // Only the latest tap counts, and a language that cannot load switches to English text without
      // tearing the screens down.
      setLang: (l) => {
        const ask = ++langAsk.current;
        loadDictWithin(l).then(() => true, () => false).then((ok) => {
          if (ask !== langAsk.current) return;
          if (!ok) setDictFailed(l);
          update((d) => ({ ...d, lang: l }));
        });
      },
      saveProfile: async (p) => update((d) => ({ ...d, profile: { ...p, updatedAt: Date.now() } })),
      patchProfile: (patch) => update((d) => (d.profile ? { ...d, profile: { ...d.profile, ...(typeof patch === 'function' ? patch(d.profile) : patch), updatedAt: Date.now() } } : d)),
      saveMastery: (sessionId, fn) => update((d) => {
        const list = d.mastery || [];
        const old = list.find((m) => m.sessionId === sessionId);
        const next = fn(old);
        if (!next) return { ...d, mastery: list.filter((m) => m.sessionId !== sessionId) };
        return { ...d, mastery: [{ ...next, updatedAt: Date.now() }, ...list.filter((m) => m.sessionId !== sessionId)] };
      }),
      replaceData: (n) => update((d) => {
        // Joined with what this device holds right now, so an answer given while the sync was running is kept.
        const before = d.learning || EMPTY;
        const learning = safeBuild(n.sessions, mergeLearning(before, n.learning) ?? EMPTY);
        droppedAudio(before, learning).forEach((ref) => dropRecording(ref));
        return { ...d, profile: n.profile, sessions: n.sessions, mastery: n.mastery, learning };
      }),
      addSession: async (s) => update((d) => ({ ...d, sessions: [s, ...d.sessions.filter((x) => x.id !== s.id)].slice(0, 300), learning: ingest(d.learning || EMPTY, s) })),
      updateSession: async (id, patch) => update((d) => {
        const sessions = d.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s));
        // A new analysis (the full AI coaching after the on-device check) is read into the profile too.
        const fresh = patch.analysis ? sessions.find((s) => s.id === id) : undefined;
        return { ...d, sessions, learning: fresh ? ingest(d.learning || EMPTY, fresh) : d.learning };
      }),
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
        // The deleted recording's sentences leave the learning profile too.
        return { ...d, sessions: d.sessions.filter((s) => s.id !== id), mastery, learning: forgetSession(d.learning || EMPTY, id) };
      }),
      removeRecording: async (id) => update((d) => {
        const { ref } = recordingUsers(d, id);
        if (!ref) return d;
        // Everything that played this file lets go of it first (see forget.ts), so nothing points at a deleted recording.
        dropRecording(ref);
        return withoutRecordings(d, new Set([ref]));
      }),
      removeAllRecordings: async () => {
        // The records let go of every recording, then the recordings folder is emptied in one go.
        update((d) => withoutRecordings(d, 'all'));
        await dropAllRecordings();
      },
      resetAll: async () => {
        try { await AsyncStorage.removeItem(KEY); } catch {}
        // The saved practice plan was made from the learner's results, so it goes too.
        try { await AsyncStorage.removeItem('lango:plan'); } catch {}
        // The saved meetings from the calendar go too.
        clearCalendar();
        forgetKey();
        await dropAllRecordings();
        // Keep the chosen language after erasing.
        setData((d) => {
          const next = { profile: null, sessions: [], mastery: [], learning: emptyLearning(), lang: d.lang ?? null };
          if (next.lang) AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
          return next;
        });
      },
    }),
    [data, ready, update, lang],
  );

  return (
    <Ctx.Provider value={value}>
      {dictOk ? children : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>}
    </Ctx.Provider>
  );
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

/** The learner's own practice. Samples are only there to show how coaching works, so they never count. */
// One counting rule everywhere (Home, Profile, Sessions): samples are never the learner's own practice.
export { ownSessions };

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
