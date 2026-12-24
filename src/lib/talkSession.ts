// A finished conversation with the coach or a rehearsal, as a session in the learner's history: the words
// they said, and the corrections made during the talk. Used by the Talk tab and the rehearsal call.
import { clean, countWords, hesitationCount, offlineAnalysis } from './analysis';
import type { CoachTurn, Level, Wrap } from './api';
import { tr } from './i18n';
import type { Target, Variety } from './target';
import type { Session } from './types';

export type TalkMsg =
  | { id: string; role: 'coach'; text: string }
  | { id: string; role: 'me'; text: string; turn?: CoachTurn };

export function talkSession(msgs: TalkMsg[], w: Wrap, level: Level | null, target: Target, variety: Variety | undefined, seconds: number): Session {
  const mine = msgs.filter((m): m is Extract<TalkMsg, { role: 'me' }> => m.role === 'me');
  const transcript = clean(mine.map((m) => m.text).join(' '));
  // On-device counts (fillers, and fair scores if the coach sent none).
  const local = offlineAnalysis(transcript, 'casual', 'talk', target);
  const grammar = mine.flatMap((m) => {
    const c = m.turn?.correction;
    return c ? [{ quote: c.said, issue: c.issue || tr('Grammar'), fix: c.better, explanation: c.why, time: null }] : [];
  });
  const pronunciation = mine.flatMap((m) => {
    const p = m.turn?.pronunciation;
    return p ? [{ word: p.word, tip: p.tip, time: null }] : [];
  });
  const vocabulary = mine.flatMap((m) => {
    const p = m.turn?.phrase;
    return p ? [{ quote: m.text.length > 90 ? `${m.text.slice(0, 88)}...` : m.text, better: p.better, explanation: p.why, time: null }] : [];
  });
  const scores = w.scores || local.scores;
  const weighted = scores.grammar * 0.3 + scores.fluency * 0.3 + scores.vocabulary * 0.2 + scores.clarity * 0.2;
  const overall = Math.round((w.overall != null ? w.overall : weighted) * 10) / 10;
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    context: 'casual',
    source: 'talk',
    durationSec: seconds ? Math.round(seconds) : null,
    transcript,
    segments: [],
    wordCount: Math.max(0, countWords(transcript) - hesitationCount(transcript, target)),
    analysis: {
      ...local,
      overall,
      level: level ?? local.level,
      scores,
      summary: w.summary || local.summary,
      grammar,
      vocabulary,
      pronunciation,
      strengths: w.wins.length ? w.wins : local.strengths,
      nextStep: w.next.join(' ') || local.nextStep,
      improved: '',
      engine: 'ai',
    },
    ...(target !== 'en' ? { target, variety: target === 'ar' ? variety || 'msa' : undefined } : null),
  };
}
