// What Home shows: today's win, the week from Monday to Sunday, the areas to work on and the biggest
// improvement. Everything is computed from saved sessions and saved practice answers only; when there
// is not enough data a function says so (returns null or a welcome) instead of guessing.
// No runtime imports, so the unit tests run it directly. Callers pass in board() and weekly() results.
import type { Learning, Session, Skill } from './types';

const DAY = 24 * 60 * 60 * 1000;

/** Text in English with {vars}: the screen translates it with t(). */
export type Line = { text: string; vars?: Record<string, string | number> };

const own = (all: Session[]) => all.filter((s) => s.source !== 'sample');
const fillersIn = (s: Session) => s.analysis.fillers.reduce((a, f) => a + (f.count || 0), 0);
const mistakesIn = (s: Session) => s.analysis.grammar.length + s.analysis.vocabulary.length + fillersIn(s);

/** Local midnight of the day that holds `t`. */
export function dayStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local midnight of the Monday of the week that holds `t`. */
export function weekStart(t: number): number {
  const d = new Date(dayStart(t));
  const back = (d.getDay() + 6) % 7; // Monday 0 ... Sunday 6
  d.setDate(d.getDate() - back);
  return d.getTime();
}

/** One practice answer or correct use on a target, with its time. */
function attemptsBetween(l: Learning, from: number, to: number) {
  const out: { skill: Skill; ok: boolean; at: number; via: string }[] = [];
  for (const s of l.skills) for (const a of s.attempts) if (a.at >= from && a.at < to) out.push({ skill: s, ok: a.ok, at: a.at, via: a.via });
  return out;
}

export type DayStat = {
  start: number;
  /** 0 is Sunday, as Date.getDay(). */
  day: number;
  words: number;
  seconds: number;
  sessions: number;
  mistakes: number;
  /** Practice answers given that day, and how many were right. */
  practiced: number;
  practicedRight: number;
  isToday: boolean;
  future: boolean;
};

/** Monday to Sunday of this week. Days still to come are marked so the chart can show them empty. */
export function weekDays(sessions: Session[], l: Learning, now: number): DayStat[] {
  const mine = own(sessions);
  const monday = weekStart(now);
  const today = dayStart(now);
  const out: DayStat[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    const start = d.getTime();
    const next = new Date(start);
    next.setDate(next.getDate() + 1);
    const end = next.getTime();
    const list = mine.filter((s) => s.createdAt >= start && s.createdAt < end);
    // Practice answers only: a correct use in an ordinary recording is not a practice activity.
    const tries = attemptsBetween(l, start, end).filter((a) => a.via !== 'recording');
    out.push({
      start,
      day: d.getDay(),
      words: list.reduce((a, s) => a + s.wordCount, 0),
      seconds: Math.round(list.reduce((a, s) => a + (s.durationSec || 0), 0)),
      sessions: list.length,
      mistakes: list.reduce((a, s) => a + mistakesIn(s), 0),
      practiced: tries.length,
      practicedRight: tries.filter((a) => a.ok).length,
      isToday: start === today,
      future: start > today,
    });
  }
  return out;
}

/** What happened on one day: its numbers, the main corrections and what went right. */
export function dayDetail(sessions: Session[], l: Learning, start: number) {
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  const end = next.getTime();
  const list = own(sessions).filter((s) => s.createdAt >= start && s.createdAt < end);
  const fixes: { quote: string; fix: string; sessionId: string }[] = [];
  for (const s of list) for (const g of s.analysis.grammar) if (g.quote && g.fix && fixes.length < 3) fixes.push({ quote: g.quote, fix: g.fix, sessionId: s.id });
  const right = attemptsBetween(l, start, end).filter((a) => a.ok);
  const improved = [...new Map(right.map((a) => [a.skill.id, a.skill])).values()].slice(0, 3);
  return { sessions: list, fixes, improved };
}

/** Sessions the coach really analysed (the same test as the week's numbers): only these can count mistakes. */
const analysed = (s: Session) => s.analysis?.engine === 'ai' || s.source === 'talk';

export type TodayNumbers = { sessions: number; words: number; mistakes: number | null; fillers: number };

/**
 * Today in three numbers: words, corrections (grammar and word choice) and filler words. From today's
 * saved sessions only. With no session today every number is 0 and `sessions` says so, so the screen can
 * show "nothing yet" instead of a proud "0 mistakes". `mistakes` is null when none of today's sessions was
 * analysed by the coach (the on-device check after a failed analysis finds no grammar).
 */
export function todayNumbers(sessions: Session[], now: number): TodayNumbers {
  const start = dayStart(now);
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  const end = next.getTime();
  const list = own(sessions).filter((s) => s.createdAt >= start && s.createdAt < end);
  const checked = list.filter(analysed);
  return {
    sessions: list.length,
    words: list.reduce((a, s) => a + s.wordCount, 0),
    mistakes: checked.length ? checked.reduce((a, s) => a + s.analysis.grammar.length + s.analysis.vocabulary.length, 0) : null,
    fillers: list.reduce((a, s) => a + fillersIn(s), 0),
  };
}

export type Win = Line & { icon: 'trophy' | 'trending-down' | 'sparkles' | 'chatbubbles' | 'mic'; welcome?: boolean };

/**
 * One positive, true sentence for the top of Home. Picked in this order: a target mastered or newly
 * improving today, words spoken today, fewer filler words per 100 words than last week, expressions
 * practiced right this week. With no data it is a welcome instead.
 */
export function todaysWin(sessions: Session[], l: Learning, fillersPer100: { now: number | null; before: number | null }, now: number): Win {
  const today = dayStart(now);
  const tomorrow = today + 36 * 60 * 60 * 1000;
  // Up to the end of the day, so something done after `now` was taken still counts.
  const end = dayStart(tomorrow);
  const mastered = l.skills.filter((s) => s.masteredAt && s.masteredAt >= today);
  if (mastered.length) return { icon: 'trophy', text: 'You mastered one of your recurring mistakes today. That is real progress.' };
  const rightToday = attemptsBetween(l, today, end).filter((a) => a.ok && a.via !== 'recording');
  const words = own(sessions).filter((s) => s.createdAt >= today && s.createdAt < end).reduce((a, s) => a + s.wordCount, 0);
  if (words > 0) return { icon: 'chatbubbles', text: words === 1 ? '1 word spoken today. Great start!' : '{n} words spoken today. Great work!', vars: { n: words } };
  if (rightToday.length) return { icon: 'sparkles', text: 'You practiced {n} of your own mistakes right today.', vars: { n: new Set(rightToday.map((a) => a.skill.id)).size } };
  const { now: f, before: fb } = fillersPer100;
  if (f != null && fb != null && f < fb) return { icon: 'trending-down', text: 'Fewer filler words this week: {now} per 100 words, down from {before}.', vars: { now: f, before: fb } };
  const week = attemptsBetween(l, now - 7 * DAY, end).filter((a) => a.ok && a.via !== 'recording');
  const fixed = new Set(week.map((a) => a.skill.id)).size;
  if (fixed) return { icon: 'sparkles', text: fixed === 1 ? 'You practiced 1 expression right this week.' : 'You practiced {n} expressions right this week.', vars: { n: fixed } };
  if (own(sessions).length) return { icon: 'mic', text: 'Welcome back. One short recording today keeps your progress moving.', welcome: true };
  return { icon: 'mic', text: "Every great speaker starts with one conversation. Let's begin.", welcome: true };
}

export type Trend = 'better' | 'worse' | 'steady' | 'new';

/**
 * Whether a target is getting better or worse, from evidence only: the last answers, how often it was
 * heard in the last 7 days against the 7 before, and whether it came back after being said right.
 */
export function trendOf(s: Skill, now: number): Trend {
  const recent = s.examples.filter((e) => e.at > now - 7 * DAY).length;
  const before = s.examples.filter((e) => e.at <= now - 7 * DAY && e.at > now - 14 * DAY).length;
  if (s.relapses > 0 && s.lastAt > now - 7 * DAY) return 'worse';
  if (s.streak >= 1 && s.attempts[0]?.ok) return 'better';
  if (before > 0 && recent > before) return 'worse';
  if (before > 0 && recent < before) return 'better';
  if (s.firstAt > now - 7 * DAY && s.attempts.length === 0) return 'new';
  return 'steady';
}

/** The two or three areas that matter most, already ranked by board(): frequency, recency, weight, relapses. */
export function topAreas(top: Skill[], now: number, n = 3): { skill: Skill; trend: Trend }[] {
  return top.slice(0, n).map((skill) => ({ skill, trend: trendOf(skill, now) }));
}

export type Highlight = Line & { icon: 'trophy' | 'trending-up' | 'trending-down'; skillId?: string };

/** The single most meaningful improvement with evidence behind it, or null when there is none yet. */
export function biggestImprovement(l: Learning, target: string, rates: { fillersPer100: { now: number | null; before: number | null }; grammarPer100: { now: number | null; before: number | null } }, now: number): Highlight | null {
  const mine = l.skills.filter((s) => s.target === target);
  const mastered = mine.filter((s) => s.status === 'mastered' && (s.masteredAt || 0) > now - 30 * DAY).sort((a, b) => (b.masteredAt || 0) - (a.masteredAt || 0))[0];
  if (mastered) return { icon: 'trophy', text: 'Mastered: you now say it right in practice and in real recordings.', skillId: mastered.id };
  const improving = mine.filter((s) => s.status === 'improving').sort((a, b) => b.streak - a.streak)[0];
  if (improving) return { icon: 'trending-up', text: 'Improving: {n} right in a row on one of your recurring mistakes.', vars: { n: improving.streak }, skillId: improving.id };
  const f = rates.fillersPer100;
  if (f.now != null && f.before != null && f.now < f.before) return { icon: 'trending-down', text: 'Filler words dropped from {before} to {now} per 100 words this week.', vars: { before: f.before, now: f.now } };
  const g = rates.grammarPer100;
  if (g.now != null && g.before != null && g.now < g.before) return { icon: 'trending-down', text: 'Grammar fixes dropped from {before} to {now} per 100 words this week.', vars: { before: g.before, now: g.now } };
  return null;
}
