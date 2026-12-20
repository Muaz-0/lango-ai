// The correction journey of one session: every fix practiced with the learner's own voice, then
// the whole paragraph read back. Pure helpers; the store keeps the records.
import type { Mastery, MasteryItem, Session } from './types';
import { buildPlan, normWords, planText } from './words';
import { asTarget } from './target';

/** Sessions that have something to master: the learner's own words with at least one grammar fix. */
export function canMaster(s: Session | undefined): s is Session {
  return !!s && (s.source === 'voice' || s.source === 'text') && fixesOf(s).length > 0;
}

/** Grammar fixes that change what is said (a fix equal to the quote has nothing to practice). */
export function fixesOf(s: Session) {
  return s.analysis.grammar.filter((g) => g.quote && g.fix && normWords(g.quote).join(' ') !== normWords(g.fix).join(' '));
}

export function newMastery(s: Session): Mastery {
  const fixes = fixesOf(s);
  const items: MasteryItem[] = fixes.map((g) => ({
    quote: g.quote,
    fix: g.fix,
    issue: g.issue,
    explanation: g.explanation,
    span: g.span ?? null,
    attempts: 0,
    misses: 0,
    hints: 0,
    verified: false,
  }));
  return {
    id: `m-${s.id}`,
    sessionId: s.id,
    target: asTarget(s.target),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    original: s.transcript,
    corrected: planText(buildPlan(s.transcript, items)),
    originalAudio: s.audio ?? null,
    items,
    status: 'practicing',
    final: null,
  };
}

export const allVerified = (m: Mastery) => m.items.length > 0 && m.items.every((i) => i.verified);

/** Fixes the learner marked as done themselves rather than saying out loud. */
export const selfMarkedCount = (m: Mastery) => m.items.filter((i) => i.verified && i.selfMarked).length;

/**
 * First hint: a clue that does not give the answer away. Names the kind of fix and how the first
 * changed word starts, never the whole word.
 */
export function clue(item: MasteryItem): { first: string; words: number } {
  const quote = new Set(normWords(item.quote));
  const fix = normWords(item.fix);
  const changed = fix.find((w) => !quote.has(w)) || fix[0] || '';
  return { first: changed.slice(0, 1).toUpperCase(), words: fix.length };
}

/** An earlier recording where the learner said this same fix correctly, from any session. */
export function ownEarlierRecording(all: Mastery[], fix: string, except?: { sessionId: string; index: number }): string | null {
  const key = normWords(fix).join(' ');
  for (const m of all) {
    for (let i = 0; i < m.items.length; i++) {
      const it = m.items[i];
      if (except && m.sessionId === except.sessionId && i === except.index) continue;
      if (it.verified && it.audioVerified && it.audio && normWords(it.fix).join(' ') === key) return it.audio;
    }
  }
  return null;
}
