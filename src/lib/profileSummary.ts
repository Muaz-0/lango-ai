// The communication profile and progress shown on Profile. Every value is calculated from saved sessions
// and the learning profile; when there is not enough data, the value is null and the screen says so.
// Pronunciation is never scored here: a transcript alone cannot show how someone sounds.
// No runtime imports, so the unit tests run it directly. The caller passes statusOf from skills.ts.
import type { Learning, Session, Skill, SkillStatus } from './types';

const DAY = 86400000;
/** Voice recordings shorter than this are left out of the speaking pace, where pauses at the start weigh too much. */
const MIN_PACE_SEC = 10;

export type CommProfile = {
  /** Strengths the coach named in the most recent sessions, newest first, without repeats. */
  strengths: string[];
  /** Words per minute over voice recordings, or null without enough recorded speech. */
  pace: number | null;
  /** Filler words per 100 words in voice recordings, or null without any. */
  fillersPer100: number | null;
  /** How many recordings the numbers above come from. */
  voiceSessions: number;
};

export type ProgressSummary = {
  sessions: number;
  speakingSec: number;
  words: number;
  /** Days with at least one session in the last 7 days, today included. */
  activeDays7: number;
  /** Recurring mistakes the learning profile now counts as mastered, or as improving. */
  mastered: number;
  improving: number;
  /** Practice answers that were right, out of all practice answers. */
  practiceRight: number;
  practiceTotal: number;
};

const own = (sessions: Session[]) => sessions.filter((s) => s.source !== 'sample');

export function commProfile(sessions: Session[], recent = 6): CommProfile {
  const mine = own(sessions);
  const seen = new Set<string>();
  const strengths: string[] = [];
  for (const s of mine.slice(0, recent)) {
    for (const st of s.analysis.strengths || []) {
      const k = st.trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      strengths.push(st.trim());
      if (strengths.length >= 3) break;
    }
    if (strengths.length >= 3) break;
  }
  const voice = mine.filter((s) => s.source === 'voice');
  const timed = voice.filter((s) => (s.durationSec || 0) >= MIN_PACE_SEC && s.wordCount > 0);
  const sec = timed.reduce((a, s) => a + (s.durationSec || 0), 0);
  const pace = sec > 0 ? Math.round((timed.reduce((a, s) => a + s.wordCount, 0) / sec) * 60) : null;
  const words = voice.reduce((a, s) => a + s.wordCount, 0);
  const fillers = voice.reduce((a, s) => a + (s.analysis.fillers || []).reduce((n, f) => n + f.count, 0), 0);
  const fillersPer100 = words > 0 ? Math.round((fillers / words) * 1000) / 10 : null;
  return { strengths, pace, fillersPer100, voiceSessions: voice.length };
}

export function progressSummary(sessions: Session[], l: Learning, statusOf: (s: Skill) => SkillStatus, now = Date.now()): ProgressSummary {
  const mine = own(sessions);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const from = start.getTime() - 6 * DAY;
  const days = new Set<number>();
  for (const s of mine) {
    if (s.createdAt < from || s.createdAt > now + DAY) continue;
    const d = new Date(s.createdAt);
    d.setHours(0, 0, 0, 0);
    days.add(d.getTime());
  }
  let mastered = 0, improving = 0, practiceRight = 0, practiceTotal = 0;
  for (const k of l.skills) {
    const st = statusOf(k);
    if (st === 'mastered') mastered++;
    else if (st === 'improving') improving++;
    for (const a of k.attempts) {
      if (a.via === 'recording') continue;
      practiceTotal++;
      if (a.ok) practiceRight++;
    }
  }
  return {
    sessions: mine.length,
    speakingSec: Math.round(mine.reduce((a, s) => a + (s.source === 'voice' ? s.durationSec || 0 : 0), 0)),
    words: mine.reduce((a, s) => a + s.wordCount, 0),
    activeDays7: days.size,
    mastered,
    improving,
    practiceRight,
    practiceTotal,
  };
}
