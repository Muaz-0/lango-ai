// What the practice planning agent gets to see: a short summary of the learner's own recent
// results in one language. Only mistakes, filler counts, hard words and average scores are
// sent, never recordings or whole transcripts.
// No runtime imports, so the unit tests can run it directly.
import type { Session } from './types';

export type PlanInput = {
  issues: { issue: string; quote: string; fix: string; sessions: number }[];
  fillers: { word: string; count: number }[];
  sounds: string[];
  scores: Partial<Record<'grammar' | 'vocabulary' | 'fluency' | 'clarity', number>>;
  sessions: number;
};

const norm = (s: string) => String(s || '').trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '');

/** The learner's own recent results in one language, newest sessions first. Null when there are none. */
export function planInput(all: Session[], target: string, recent = 8): PlanInput | null {
  const list = all
    .filter((s) => s.source !== 'sample' && (s.target || 'en') === target && s.analysis)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, recent);
  if (!list.length) return null;

  const issues = new Map<string, PlanInput['issues'][number]>();
  for (const s of list) {
    const seen = new Set<string>();
    for (const g of s.analysis.grammar || []) {
      const k = norm(g.issue).toLowerCase();
      if (!k) continue;
      const it = issues.get(k) || { issue: norm(g.issue), quote: norm(g.quote), fix: norm(g.fix), sessions: 0 };
      if (!seen.has(k)) { it.sessions++; seen.add(k); }
      issues.set(k, it);
    }
  }

  const fillers = new Map<string, number>();
  for (const s of list.slice(0, 5)) {
    for (const f of s.analysis.fillers || []) {
      const w = norm(f.word).toLowerCase();
      if (w) fillers.set(w, (fillers.get(w) || 0) + (f.count || 0));
    }
  }

  const sounds: string[] = [];
  for (const s of list.slice(0, 5)) {
    for (const p of s.analysis.pronunciation || []) {
      const w = norm(p.word);
      if (w && !sounds.includes(w)) sounds.push(w);
    }
  }

  const scores: PlanInput['scores'] = {};
  const scored = list.filter((s) => s.analysis.engine === 'ai' || s.source === 'talk').slice(0, 3);
  if (scored.length) {
    for (const k of ['grammar', 'vocabulary', 'fluency', 'clarity'] as const) {
      const v = scored.map((s) => s.analysis.scores?.[k]).filter((n): n is number => typeof n === 'number');
      if (v.length) scores[k] = Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10;
    }
  }

  const out: PlanInput = {
    issues: [...issues.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 5),
    fillers: [...fillers.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([word, count]) => ({ word, count })),
    sounds: sounds.slice(0, 5),
    scores,
    sessions: list.length,
  };
  if (!out.issues.length && !out.fillers.length && !out.sounds.length && !Object.keys(scores).length) return null;
  return out;
}
