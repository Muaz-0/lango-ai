// What the learner's own history says: what to practice next, and how the week went.
// Everything here is computed from saved sessions and correction journeys only, never guessed.
// No runtime imports, so the unit tests can run it directly.
import type { Mastery, Session } from './types';
import type { ContextKey } from './theme';

const DAY = 24 * 60 * 60 * 1000;
const own = (all: Session[]) => all.filter((s) => s.source !== 'sample').sort((a, b) => b.createdAt - a.createdAt);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const label = (s: string) => String(s || '').trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '');
const key = (s: string) => label(s).toLowerCase();
const fillerCount = (s: Session) => s.analysis.fillers.reduce((a, f) => a + (f.count || 0), 0);


/** Grammar fixes in a session that can be practiced (a quote and its fix). */
const fixCount = (s: Session) => s.analysis.grammar.filter((g) => g.quote && g.fix).length;
export type Skill = 'grammar' | 'vocabulary' | 'fluency' | 'clarity';
const SKILLS: Skill[] = ['grammar', 'vocabulary', 'fluency', 'clarity'];

/** Grammar issues that came back in more than one session, most frequent first. */
export function recurringIssues(sessions: Session[], limit = 10) {
  const counts = new Map<string, { issue: string; sessions: number; times: number; last: number }>();
  for (const s of own(sessions).slice(0, limit)) {
    const seen = new Set<string>();
    for (const g of s.analysis.grammar) {
      const k = key(g.issue);
      if (!k) continue;
      const c = counts.get(k) || { issue: label(g.issue), sessions: 0, times: 0, last: 0 };
      c.times++;
      if (!seen.has(k)) { c.sessions++; seen.add(k); }
      c.last = Math.max(c.last, s.createdAt);
      counts.set(k, c);
    }
  }
  return [...counts.values()].sort((a, b) => b.sessions - a.sessions || b.times - a.times || b.last - a.last);
}

/** Average of each skill over the most recent sessions, and whether it is going up or down. */
export function skillTrends(sessions: Session[]) {
  const list = own(sessions).filter((s) => s.analysis.engine === 'ai' || s.source === 'talk');
  const recent = list.slice(0, 3);
  const before = list.slice(3, 6);
  return SKILLS.map((k) => {
    const now = avg(recent.map((s) => s.analysis.scores[k]));
    const then = avg(before.map((s) => s.analysis.scores[k]));
    return { skill: k, now: r1(now), change: now != null && then != null ? r1(now - then) : null };
  });
}

export type Tier = { name: 'foundation' | 'building' | 'stretch'; seconds: number; context: ContextKey };

/** How hard the next exercise should be, from the learner's recent overall scores. */
export function tierFor(sessions: Session[]): Tier {
  const recent = own(sessions).slice(0, 5).map((s) => s.analysis.overall);
  const a = avg(recent) ?? 0;
  if (recent.length < 2 || a < 5.5) return { name: 'foundation', seconds: 30, context: 'casual' };
  if (a < 7.5) return { name: 'building', seconds: 60, context: 'professional' };
  return { name: 'stretch', seconds: 90, context: 'presentation' };
}

export type Rec = {
  kind: 'continue' | 'master' | 'issue' | 'skill' | 'stretch' | 'start';
  /** English text with {vars}; screens translate it. */
  title: string;
  why: string;
  vars: Record<string, string | number>;
  icon: string;
  route: { pathname: string; params?: Record<string, string> };
};

/**
 * Up to three next exercises, each tied to something in the learner's own results:
 * an unfinished correction journey, a mistake that keeps coming back, the weakest skill,
 * and a harder task once scores are rising.
 */
export function nextPractice(sessions: Session[], mastery: Mastery[]): Rec[] {
  const list = own(sessions);
  const out: Rec[] = [];
  if (!list.length) {
    return [{ kind: 'start', title: 'Record your first practice', why: 'Your next steps will come from your own results.', vars: {}, icon: 'mic', route: { pathname: '/practice' } }];
  }

  // A journey counts as started once a fix was tried. Only reading an explanation or a translation does not start one.
  const open = mastery.find((m) => m.status === 'practicing' && m.items.some((i) => i.attempts > 0 || i.verified) && list.some((s) => s.id === m.sessionId));
  if (open) {
    const left = open.items.filter((i) => !i.verified).length;
    out.push({
      kind: 'continue',
      title: left ? 'Finish fixing your last paragraph' : 'Read your paragraph back',
      why: left === 1 ? '1 fix is still red.' : left ? '{n} fixes are still red.' : 'All fixes are done. Read the whole paragraph to master it.',
      vars: { n: left },
      icon: 'trophy-outline',
      route: { pathname: '/master/[id]', params: { id: open.sessionId } },
    });
  } else {
    const latest = list.find((s) => (s.source === 'voice' || s.source === 'text') && s.analysis.grammar.some((g) => g.quote && g.fix));
    if (latest && !mastery.some((m) => m.sessionId === latest.id)) {
      out.push({
        kind: 'master',
        title: 'Master your latest paragraph',
        why: fixCount(latest) === 1 ? 'Practice its 1 fix with your own voice, then read it all back.' : 'Practice its {n} fixes with your own voice, then read it all back.',
        vars: { n: fixCount(latest) },
        icon: 'trophy-outline',
        route: { pathname: '/master/[id]', params: { id: latest.id } },
      });
    }
  }

  const issue = recurringIssues(list).find((i) => i.sessions >= 2);
  if (issue) {
    out.push({
      kind: 'issue',
      title: 'Drill "{issue}"',
      why: 'It came up in {n} of your recent sessions.',
      vars: { issue: issue.issue, n: issue.sessions },
      icon: 'repeat',
      route: { pathname: '/drill', params: { issue: issue.issue } },
    });
  }

  const tier = tierFor(list);
  const trends = skillTrends(list).filter((t) => t.now != null);
  const weakest = [...trends].sort((a, b) => (a.now as number) - (b.now as number))[0];
  const words = list.slice(0, 5).reduce((a, s) => a + s.wordCount, 0);
  const fillersPer100 = words ? (list.slice(0, 5).reduce((a, s) => a + fillerCount(s), 0) / words) * 100 : 0;
  if (weakest && (weakest.now as number) < 8) {
    const focus = weakest.skill === 'fluency' && fillersPer100 >= 3
      ? 'Speak for {sec} seconds and replace every filler with a short pause.'
      : weakest.skill === 'grammar'
        ? 'Speak for {sec} seconds about your week, slowly, checking each verb.'
        : weakest.skill === 'vocabulary'
          ? 'Speak for {sec} seconds and use three precise words instead of "good", "nice" or "thing".'
          : 'Speak for {sec} seconds with one idea per sentence and a clear ending.';
    out.push({
      kind: 'skill',
      title: 'Work on your {skill}',
      why: focus,
      vars: { skill: weakest.skill, sec: tier.seconds, score: weakest.now as number },
      icon: 'barbell-outline',
      route: { pathname: '/practice', params: { context: tier.context } },
    });
  }

  // Scores rising: step up to a longer, more demanding task.
  const rising = trends.filter((t) => (t.change ?? 0) > 0.3).length >= 2;
  if (rising && tier.name !== 'foundation' && out.length < 3) {
    out.push({
      kind: 'stretch',
      title: 'Ready for a harder task',
      why: 'Your scores are rising. Try a {sec} second answer in a {context} setting.',
      vars: { sec: tier.seconds, context: tier.context },
      icon: 'trending-up',
      route: { pathname: '/practice', params: { context: tier.context } },
    });
  }
  return out.slice(0, 3);
}

export type Week = {
  from: number;
  to: number;
  sessions: number;
  spokenSessions: number;
  typedSessions: number;
  days: number;
  seconds: number;
  words: number;
  scores: { skill: Skill; now: number | null; before: number | null }[];
  overall: { now: number | null; before: number | null };
  grammarPer100: { now: number | null; before: number | null };
  fillersPer100: { now: number | null; before: number | null };
  vocabTips: number;
  topIssues: { issue: string; times: number }[];
  fixesVerified: number;
  mastered: number;
  hasPrevious: boolean;
};

/** The last seven days of practice next to the seven days before, from saved results only. */
export function weekly(sessions: Session[], mastery: Mastery[], now = Date.now()): Week {
  const all = own(sessions);
  const from = now - 7 * DAY;
  const thisWeek = all.filter((s) => s.createdAt > from && s.createdAt <= now);
  const lastWeek = all.filter((s) => s.createdAt > from - 7 * DAY && s.createdAt <= from);
  const scored = (l: Session[]) => l.filter((s) => s.analysis.engine === 'ai' || s.source === 'talk');
  const per100 = (l: Session[], f: (s: Session) => number) => {
    const w = l.reduce((a, s) => a + s.wordCount, 0);
    return w >= 20 ? r1((l.reduce((a, s) => a + f(s), 0) / w) * 100) : null;
  };
  const issues = new Map<string, { issue: string; times: number }>();
  for (const s of thisWeek) for (const g of s.analysis.grammar) {
    const k = key(g.issue);
    if (!k) continue;
    const c = issues.get(k) || { issue: label(g.issue), times: 0 };
    c.times++;
    issues.set(k, c);
  }
  const inWeek = (t?: number) => !!t && t > from && t <= now;
  return {
    from,
    to: now,
    sessions: thisWeek.length,
    spokenSessions: thisWeek.filter((s) => s.source === 'voice' || s.source === 'talk').length,
    typedSessions: thisWeek.filter((s) => s.source === 'text').length,
    days: new Set(thisWeek.map((s) => new Date(s.createdAt).toDateString())).size,
    seconds: Math.round(thisWeek.reduce((a, s) => a + (s.durationSec || 0), 0)),
    words: thisWeek.reduce((a, s) => a + s.wordCount, 0),
    scores: SKILLS.map((k) => ({ skill: k, now: r1(avg(scored(thisWeek).map((s) => s.analysis.scores[k]))), before: r1(avg(scored(lastWeek).map((s) => s.analysis.scores[k]))) })),
    overall: { now: r1(avg(thisWeek.map((s) => s.analysis.overall))), before: r1(avg(lastWeek.map((s) => s.analysis.overall))) },
    grammarPer100: { now: per100(thisWeek, (s) => s.analysis.grammar.length), before: per100(lastWeek, (s) => s.analysis.grammar.length) },
    fillersPer100: { now: per100(thisWeek, fillerCount), before: per100(lastWeek, fillerCount) },
    vocabTips: thisWeek.reduce((a, s) => a + s.analysis.vocabulary.length, 0),
    topIssues: [...issues.values()].sort((a, b) => b.times - a.times).slice(0, 3),
    fixesVerified: mastery.reduce((a, m) => a + m.items.filter((i) => inWeek(i.verifiedAt)).length, 0),
    mastered: mastery.filter((m) => m.status === 'mastered' && inWeek(m.completedAt)).length,
    hasPrevious: lastWeek.length > 0,
  };
}
