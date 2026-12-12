import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Profile, Session } from './types';
import { mistakeTotal } from './analysis';

const KEY = 'lango:v1';

type Data = { profile: Profile | null; sessions: Session[] };

type Store = Data & {
  ready: boolean;
  saveProfile: (p: Profile) => Promise<void>;
  addSession: (s: Session) => Promise<void>;
  removeSession: (id: string) => Promise<void>;
  resetAll: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({ profile: null, sessions: [] });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        setData({ profile: parsed.profile ?? null, sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [] });
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const persist = useCallback((next: Data) => {
    setData(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const value = useMemo<Store>(
    () => ({
      ...data,
      ready,
      saveProfile: async (p) => persist({ ...data, profile: p }),
      addSession: async (s) => persist({ ...data, sessions: [s, ...data.sessions].slice(0, 300) }),
      removeSession: async (id) => persist({ ...data, sessions: data.sessions.filter((s) => s.id !== id) }),
      resetAll: async () => {
        await AsyncStorage.removeItem(KEY).catch(() => {});
        setData({ profile: null, sessions: [] });
      },
    }),
    [data, ready, persist],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export function useStats() {
  const { sessions } = useStore();
  const [now] = useState(() => Date.now());
  return useMemo(() => {
    const today = dayKey(now);
    const todays = sessions.filter((s) => dayKey(s.createdAt) === today);
    const sum = (arr: Session[], f: (s: Session) => number) => arr.reduce((a, s) => a + f(s), 0);
    const avg = (arr: Session[]) => (arr.length ? Math.round((sum(arr, (s) => s.analysis.overall) / arr.length) * 10) / 10 : 0);

    const todayMistakes = {
      fillers: sum(todays, (s) => mistakeTotal(s.analysis).fillers),
      grammar: sum(todays, (s) => s.analysis.grammar.length),
      pronunciation: sum(todays, (s) => s.analysis.pronunciation.length),
      vocabulary: sum(todays, (s) => s.analysis.vocabulary.length),
    };

    const week: { label: string; words: number; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const k = dayKey(d.getTime());
      week.push({
        label: 'SMTWTFS'[d.getDay()],
        words: sum(sessions.filter((s) => dayKey(s.createdAt) === k), (s) => s.wordCount),
        isToday: i === 0,
      });
    }

    // Consecutive days with at least one session, counting back from today (or yesterday).
    const days = new Set(sessions.map((s) => dayKey(s.createdAt)));
    let streak = 0;
    const cursor = new Date();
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
