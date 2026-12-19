import { analyzeRemote } from './api';
import { clean, countWords, findTime, hesitationCount, mergeAnalysis, offlineAnalysis } from './analysis';
import type { Analysis, Segment, Session, Word } from './types';
import { keepRecording } from './audioStore';
import { findSpan } from './words';
import type { ContextKey } from './theme';
import { asTarget, type Target, type Variety } from './target';

export async function buildSession(input: {
  transcript: string;
  segments?: Segment[];
  context: ContextKey;
  source: Session['source'];
  durationSec?: number | null;
  target?: Target;
  variety?: Variety;
  /** Voice sessions: the recording and the time of every word, so mistakes can be played back. */
  audioUri?: string | null;
  words?: Word[];
}): Promise<Session> {
  const target: Target = asTarget(input.target);
  const variety = target === 'ar' ? input.variety || 'msa' : undefined;
  const transcript = clean(input.transcript);
  const segments = input.segments || [];
  let analysis: Analysis;
  try {
    const ai = await analyzeRemote(transcript, input.context, segments, input.source === 'text' ? 'text' : 'voice', target, variety);
    analysis = mergeAnalysis(ai, transcript, target);
  } catch {
    analysis = offlineAnalysis(transcript, input.context, input.source, target);
  }
  if (input.source !== 'voice') analysis.pronunciation = [];
  if (segments.length >= 2) {
    for (const g of analysis.grammar) if (g.time == null) g.time = findTime(segments, g.quote);
    for (const v of analysis.vocabulary) if (v.time == null) v.time = findTime(segments, v.quote);
    for (const p of analysis.pronunciation) if (p.time == null) p.time = findTime(segments, p.word);
  }

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const words = input.source === 'voice' && input.words?.length ? input.words : undefined;
  // Where each mistake was said, to the word, for "Hear your mistake".
  if (words) {
    for (const g of analysis.grammar) {
      const span = findSpan(words, g.quote);
      g.span = span ? { start: span.start, end: span.end } : null;
      if (span && g.time == null) g.time = Math.round(span.start * 10) / 10;
    }
  }
  const audio = input.source === 'voice' ? await keepRecording(input.audioUri, `session-${id}`) : null;

  return {
    id,
    createdAt: Date.now(),
    context: input.context,
    source: input.source,
    durationSec: input.durationSec ?? null,
    transcript,
    segments,
    wordCount: Math.max(0, countWords(transcript) - hesitationCount(transcript, target)),
    analysis,
    ...(target !== 'en' ? { target, variety } : null),
    ...(audio ? { audio } : null),
    ...(words ? { words } : null),
  };
}
