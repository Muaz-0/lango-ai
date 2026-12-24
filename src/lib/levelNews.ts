// What is new in the score since Practice was last looked at: points just earned, and a level just reached.
// Kept only while the app is open, and nothing is stored for it. The page tells it the score each time it is on
// screen (`look`), and shows what comes back. No runtime imports, so the unit tests run it directly.
import type { League } from './score';

export type LevelNews = {
  /** Points added since the last look (0 for none), and a number that changes with each new gain. */
  gained: number;
  burst: number;
  /** The level just reached, until the learner closes its screen. */
  up: League | null;
};

// Lowest first, the same order as LEAGUES in score.ts (a unit test keeps the two together).
export const LEVEL_ORDER: League[] = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
const rank = (l: League) => LEVEL_ORDER.indexOf(l);
let seen: { target: string; points: number; league: League } | null = null;
let news: LevelNews = { gained: 0, burst: 0, up: null };
const listeners = new Set<() => void>();
const set = (n: LevelNews) => { news = n; listeners.forEach((f) => f()); };

export const levelNews = () => news;
export function onLevelNews(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** Practice is on screen with this score. The first look, and a change of language, only remember it. */
export function look(target: string, points: number, league: League) {
  const was = seen;
  seen = { target, points, league };
  if (!was || was.target !== target) return;
  const more = points > was.points;
  const higher = rank(league) > rank(was.league);
  if (more || higher) set({ gained: more ? points - was.points : news.gained, burst: more ? news.burst + 1 : news.burst, up: higher ? league : news.up });
}

/** The level-up screen was closed. */
export function closeLevelUp() {
  if (news.up) set({ ...news, up: null });
}

/** The "+N points" note has been shown: it does not show again for the same gain. */
export function shownGain() {
  if (news.gained) set({ ...news, gained: 0 });
}

/** The saved data was replaced or erased (sign in, a sync from another device, erase everything): the next look
 *  only remembers the score. Points that arrived that way were not just earned here, so nothing is celebrated. */
export function forgetLevelNews() {
  seen = null;
  if (news.gained || news.up) set({ gained: 0, burst: news.burst, up: null });
}

/** For tests: forget everything. */
export function resetLevelNews() {
  seen = null;
  news = { gained: 0, burst: 0, up: null };
}
