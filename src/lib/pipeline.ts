import { analyzeRemote, FriendlyError } from './api';
import { getNative, tr } from './i18n';
import { clean, countWords, findTime, hesitationCount, mergeAnalysis, offlineAnalysis } from './analysis';
import type { Analysis, Segment, Session, Word } from './types';
import { keepRecording } from './audioStore';
import { findSpan } from './words';
import type { ContextKey } from './theme';
import type { VoiceNote } from './voiceId';
import { asTarget, type Target, type Variety } from './target';

/** Why the full AI coaching did not run, so the result can say so and offer another try. */
export type AiError = { message: string; ref?: string };

/** The coach's analysis, or the quick on-device check (with the reason) when the coach could not be reached. */
async function analyze(transcript: string, context: ContextKey, segments: Segment[], source: Session['source'], target: Target, variety: Variety | undefined, rid?: string): Promise<{ analysis: Analysis; aiError: AiError | null }> {
  try {
    const ai = await analyzeRemote(transcript, context, segments, source === 'text' ? 'text' : 'voice', target, variety, rid);
    return { analysis: mergeAnalysis(ai, transcript, target), aiError: null };
  } catch (e) {
    const aiError: AiError = e instanceof FriendlyError ? { message: e.message, ref: e.ref } : { message: tr('Something went wrong. Please try again.') };
    console.info('[lango] full analysis failed, showing the on-device check', aiError.ref || '');
    return { analysis: offlineAnalysis(transcript, context, source, target), aiError };
  }
}

/** Puts each mistake at the moment it was said: by segment, and to the word when word times exist. */
function placeMistakes(analysis: Analysis, source: Session['source'], segments: Segment[], words: Word[] | undefined) {
  if (source !== 'voice') analysis.pronunciation = [];
  if (segments.length >= 2) {
    for (const g of analysis.grammar) if (g.time == null) g.time = findTime(segments, g.quote);
    for (const v of analysis.vocabulary) if (v.time == null) v.time = findTime(segments, v.quote);
    for (const p of analysis.pronunciation) if (p.time == null) p.time = findTime(segments, p.word);
  }
  // Where each mistake was said, to the word, for "Hear your mistake".
  if (words) {
    for (const g of analysis.grammar) {
      const span = findSpan(words, g.quote);
      g.span = span ? { start: span.start, end: span.end } : null;
      if (span && g.time == null) g.time = Math.round(span.start * 10) / 10;
    }
  }
}

/** Runs the full AI coaching again for a session that only got the on-device check. Throws a FriendlyError if it fails again. */
export async function reanalyze(s: Session): Promise<Analysis> {
  const target: Target = asTarget(s.target);
  const ai = await analyzeRemote(s.transcript, s.context, s.segments || [], s.source === 'text' ? 'text' : 'voice', target, s.variety);
  const analysis = mergeAnalysis(ai, s.transcript, target);
  placeMistakes(analysis, s.source, s.segments || [], s.words);
  return analysis;
}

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
  /** Ties this analysis to the transcription in the server logs. */
  rid?: string;
  /** The learning target this recording was made for. */
  skillId?: string;
  /** What voice recognition did with this recording, when it was on. */
  voiceId?: VoiceNote | null;
}): Promise<Session> {
  const target: Target = asTarget(input.target);
  const variety = target === 'ar' ? input.variety || 'msa' : undefined;
  const transcript = clean(input.transcript);
  const segments = input.segments || [];
  const { analysis, aiError } = await analyze(transcript, input.context, segments, input.source, target, variety, input.rid);

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const words = input.source === 'voice' && input.words?.length ? input.words : undefined;
  placeMistakes(analysis, input.source, segments, words);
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
    ...(aiError ? { aiError } : null),
    ...(input.skillId ? { skillId: input.skillId } : null),
    ...(input.voiceId ? { voiceId: input.voiceId } : null),
    ...(analysis.engine === 'ai' ? { explainedIn: getNative() } : null),
  };
}
