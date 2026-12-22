// The week in numbers: the last seven days (today and the six days before it) next to the seven days
// before those. Used by "Your week" on Home and by the weekly report.
// Everything is counted from saved sessions and saved practice answers. Nothing is estimated: a rate
// with too few words behind it is null, and a ring with no last week to compare with has no fill.
// No runtime imports, so the unit tests run this file directly (the caller passes in mistakesIn from skills.ts).
import type { Learning, Mastery, Session, Skill, SkillCategory } from './types';

/** A rate per 1,000 words needs at least this many analysed words, or it is noise. */
export const MIN_RATE_WORDS = 100;

export type Range = { from: number; to: number };

/** Local midnight of the day that holds `t`. */
function dayStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local midnight `n` days after the day that holds `t` (negative: before). Safe across clock changes. */
function shiftDays(t: number, n: number): number {
  const d = new Date(dayStart(t));
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** This week: from midnight six days ago up to the end of today. Last week: the seven days before that. */
export function weekRanges(now: number): { now: Range; before: Range } {
  const from = shiftDays(now, -6);
  return { now: { from, to: shiftDays(now, 1) }, before: { from: shiftDays(now, -13), to: from } };
}

const own = (all: Session[]) => all.filter((s) => s.source !== 'sample');
const spoken = (s: Session) => s.source === 'voice' || s.source === 'talk';
/** Sessions the coach really analysed. The on-device check after a failed analysis finds no grammar, so it is left out of every count of mistakes. */
const analysed = (s: Session) => s.analysis?.engine === 'ai' || s.source === 'talk';
const fillersIn = (s: Session) => (s.analysis?.fillers || []).reduce((a, f) => a + (f.count || 0), 0);
const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export type Issue = 'fillers' | 'grammar' | 'vocabulary' | 'pronunciation';
export const ISSUES: Issue[] = ['fillers', 'grammar', 'vocabulary', 'pronunciation'];
export type ScoreKey = 'grammar' | 'vocabulary' | 'fluency' | 'clarity';
export const SCORES: ScoreKey[] = ['grammar', 'vocabulary', 'fluency', 'clarity'];

export type WeekTotals = Range & {
  /** Every session of the learner's own: recorded, live coach and typed. */
  sessions: number;
  spokenSessions: number;
  typedSessions: number;
  /** Different days with at least one session. */
  days: number;
  /** Seconds of recordings. */
  seconds: number;
  /** Words said in recordings and live coach sessions. Typed words are not spoken, so they are not in here. */
  words: number;
  /** Practice answers given (voice, typed, or a fix said back), and how many were right. */
  practiced: number;
  practicedRight: number;
  /** Sessions the coach analysed, and the words in them: what the counts and rates below are measured on. */
  analysed: number;
  analysedWords: number;
  /** Total occurrences. Pronunciation is counted in spoken sessions only. */
  count: Record<Issue, number>;
  /** Occurrences per 1,000 analysed words. Null when there are too few words to say. */
  per1000: Record<Issue, number | null>;
  overall: number | null;
  scores: Record<ScoreKey, number | null>;
};

type Try = { skill: Skill; ok: boolean; via: string };

function triesIn(l: Learning, r: Range): Try[] {
  const out: Try[] = [];
  for (const s of l.skills || []) for (const a of s.attempts || []) if (a.at >= r.from && a.at < r.to) out.push({ skill: s, ok: a.ok, via: a.via });
  return out;
}

/** Everything counted in one range of days. */
export function totals(sessions: Session[], l: Learning, r: Range): WeekTotals {
  const list = own(sessions).filter((s) => s.createdAt >= r.from && s.createdAt < r.to);
  const talked = list.filter(spoken);
  const checked = list.filter(analysed);
  const analysedWords = checked.reduce((a, s) => a + (s.wordCount || 0), 0);
  const spokenWords = checked.filter(spoken).reduce((a, s) => a + (s.wordCount || 0), 0);
  const count: Record<Issue, number> = {
    fillers: checked.reduce((a, s) => a + fillersIn(s), 0),
    grammar: checked.reduce((a, s) => a + (s.analysis.grammar?.length || 0), 0),
    vocabulary: checked.reduce((a, s) => a + (s.analysis.vocabulary?.length || 0), 0),
    pronunciation: checked.filter(spoken).reduce((a, s) => a + (s.analysis.pronunciation?.length || 0), 0),
  };
  const rate = (n: number, words: number) => (words >= MIN_RATE_WORDS ? r1((n / words) * 1000) : null);
  // Practice answers only: the right words heard in an ordinary recording are not a practice activity.
  const tries = triesIn(l, r).filter((a) => a.via !== 'recording');
  const scores = {} as Record<ScoreKey, number | null>;
  for (const k of SCORES) scores[k] = avg(checked.map((s) => s.analysis.scores[k]));
  return {
    ...r,
    sessions: list.length,
    spokenSessions: talked.length,
    typedSessions: list.filter((s) => s.source === 'text').length,
    days: new Set(list.map((s) => dayStart(s.createdAt))).size,
    seconds: Math.round(list.reduce((a, s) => a + (s.durationSec || 0), 0)),
    words: talked.reduce((a, s) => a + (s.wordCount || 0), 0),
    practiced: tries.length,
    practicedRight: tries.filter((a) => a.ok).length,
    analysed: checked.length,
    analysedWords,
    count,
    per1000: {
      fillers: rate(count.fillers, analysedWords),
      grammar: rate(count.grammar, analysedWords),
      vocabulary: rate(count.vocabulary, analysedWords),
      pronunciation: rate(count.pronunciation, spokenWords),
    },
    overall: avg(checked.map((s) => s.analysis.overall)),
    scores,
  };
}

export type RingKey = 'speaking' | 'sessions' | 'practice';

export type Ring = {
  key: RingKey;
  /** This week: seconds spoken, sessions, or practice answers. */
  value: number;
  /** The same measure last week, or null when last week had none of it (then there is nothing to compare with). */
  before: number | null;
  /** How far the ring is closed: this week as a share of last week, 1 when last week was matched or passed. Null without a last week. */
  fill: number | null;
};

/** The three rings. Each closes against the learner's own last week, never against a goal nobody set. */
export function rings(now: WeekTotals, before: WeekTotals): Ring[] {
  const ring = (key: RingKey, value: number, prev: number): Ring => ({ key, value, before: prev > 0 ? prev : null, fill: prev > 0 ? Math.min(1, value / prev) : null });
  return [
    ring('speaking', now.seconds, before.seconds),
    ring('sessions', now.sessions, before.sessions),
    ring('practice', now.practiced, before.practiced),
  ];
}

export type DayDot = { start: number; /** 0 is Sunday, as Date.getDay(). */ day: number; sessions: number; isToday: boolean };

/** The seven days of this week, oldest first, ending today. */
export function dayDots(sessions: Session[], now: number): DayDot[] {
  const mine = own(sessions);
  const today = dayStart(now);
  const out: DayDot[] = [];
  for (let i = -6; i <= 0; i++) {
    const start = shiftDays(now, i);
    const end = shiftDays(now, i + 1);
    out.push({ start, day: new Date(start).getDay(), sessions: mine.filter((s) => s.createdAt >= start && s.createdAt < end).length, isToday: start === today });
  }
  return out;
}

/** What Home needs: the two weeks, the rings and the days. */
export function weekCard(sessions: Session[], l: Learning, now: number) {
  const r = weekRanges(now);
  const cur = totals(sessions, l, r.now);
  const prev = totals(sessions, l, r.before);
  return { now: cur, before: prev, rings: rings(cur, prev), days: dayDots(sessions, now), started: cur.sessions > 0 || cur.practiced > 0, hasBefore: prev.sessions > 0 || prev.practiced > 0 };
}

/** A mistake that was heard this week, with the learning target it belongs to when there is one. */
export type Repeated = {
  id: string;
  title: { label?: string; before: string; after: string; category: SkillCategory };
  /** Times heard this week, and in how many sessions. */
  times: number;
  sessions: number;
  /** The learning target, when the profile has one (it then has a page to open). */
  skill: Skill | null;
  /** Answered right in practice this week. */
  practicedRight: boolean;
};

/** A mistake of the learner's own that was answered right in practice this week. */
export type Corrected = { skill: Skill; right: number; tries: number };

export type RateLine = { key: Issue; now: number | null; before: number | null };

export type WeekReport = {
  now: WeekTotals;
  before: WeekTotals;
  /** Last week has sessions, so the two weeks can be put side by side. */
  hasBefore: boolean;
  rings: Ring[];
  days: DayDot[];
  /** Frequency per 1,000 words, this week and last. Pronunciation only when the data has any. */
  rates: RateLine[];
  /** Mistakes heard this week, most frequent first. */
  repeated: Repeated[];
  /** Successfully corrected: practised right this week. */
  corrected: Corrected[];
  /** Right words heard in an ordinary recording this week, on a mistake the learner used to make. */
  usedRight: number;
  /** Targets that reached "mastered" this week (by the evidence rule in skills.ts). */
  mastered: Skill[];
  /** Fixes said back right in Master this session, and paragraphs read back in full, this week. */
  fixesVerified: number;
  paragraphsMastered: number;
  /** Heard this week and not yet answered right in practice this week. */
  still: Repeated[];
};

/** How one session's mistakes map to learning targets: `mistakesIn` from skills.ts. */
export type Finder = (s: Session) => { key: Repeated['title'] & { id: string }; times: number }[];

/** The weekly report. Pass the saved sessions, the learning profile, the correction journeys and `mistakesIn`. */
export function weekReport(sessions: Session[], l: Learning, mastery: Mastery[], now: number, mistakesIn: Finder): WeekReport {
  const r = weekRanges(now);
  const cur = totals(sessions, l, r.now);
  const prev = totals(sessions, l, r.before);
  const inWeek = (t?: number | null) => !!t && t >= r.now.from && t < r.now.to;

  const tries = triesIn(l, r.now);
  const byId = new Map<string, Corrected>();
  for (const a of tries) {
    if (a.via === 'recording') continue;
    const c = byId.get(a.skill.id) || { skill: a.skill, right: 0, tries: 0 };
    c.tries++;
    if (a.ok) c.right++;
    byId.set(a.skill.id, c);
  }
  const corrected = [...byId.values()].filter((c) => c.right > 0).sort((a, b) => b.right - a.right || b.tries - a.tries);
  const rightIds = new Set(corrected.map((c) => c.skill.id));

  const skills = new Map((l.skills || []).map((s) => [s.id, s]));
  const heard = new Map<string, Repeated>();
  for (const s of own(sessions)) {
    if (s.createdAt < r.now.from || s.createdAt >= r.now.to || !analysed(s)) continue;
    const seen = new Set<string>();
    for (const f of mistakesIn(s)) {
      const id = f.key.id;
      const skill = skills.get(id) || null;
      const e = heard.get(id) || { id, title: skill || f.key, times: 0, sessions: 0, skill, practicedRight: rightIds.has(id) };
      e.times += f.times;
      if (!seen.has(id)) { e.sessions++; seen.add(id); }
      heard.set(id, e);
    }
  }
  const repeated = [...heard.values()].sort((a, b) => b.times - a.times || b.sessions - a.sessions);

  const anyPron = cur.count.pronunciation > 0 || prev.count.pronunciation > 0;
  return {
    now: cur,
    before: prev,
    hasBefore: prev.sessions > 0,
    rings: rings(cur, prev),
    days: dayDots(sessions, now),
    rates: ISSUES.filter((k) => k !== 'pronunciation' || anyPron).map((key) => ({ key, now: cur.per1000[key], before: prev.per1000[key] })),
    repeated,
    corrected,
    usedRight: tries.filter((a) => a.via === 'recording' && a.ok).length,
    mastered: (l.skills || []).filter((s) => s.status === 'mastered' && inWeek(s.masteredAt)),
    fixesVerified: mastery.reduce((a, m) => a + m.items.filter((i) => i.verified && inWeek(i.verifiedAt)).length, 0),
    paragraphsMastered: mastery.filter((m) => m.status === 'mastered' && inWeek(m.completedAt)).length,
    still: repeated.filter((x) => !x.practicedRight && x.skill?.status !== 'mastered'),
  };
}
