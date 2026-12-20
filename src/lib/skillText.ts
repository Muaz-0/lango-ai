// How a learning target is named and coloured on screen, and which part of a recording to play for it.
import { colors } from './theme';
import { ltr, tr } from './i18n';
import { changed, normWords, type Shown } from './skills';
import type { Session, Skill, SkillCategory, SkillExample, Span } from './types';

const CATEGORY: Record<SkillCategory, string> = {
  agreement: 'Agreement', tense: 'Verb tense', article: 'Articles', preposition: 'Prepositions', structure: 'Sentence structure',
  vocabulary: 'Word choice', expression: 'Natural expressions', clarity: 'Clarity', filler: 'Filler words', other: 'Grammar',
};
export const categoryName = (c: SkillCategory) => tr(CATEGORY[c] || 'Grammar');

/** The learning target in a few words: "was → were", or a named habit such as "Past tense". */
export function skillTitle(s: Pick<Skill, 'label' | 'before' | 'after' | 'category'>): string {
  if (s.label) return tr(s.label);
  if (s.category === 'filler') return tr('Fewer "{word}"', { word: s.before });
  if (s.before && s.after) return ltr(`${s.before} \u2192 ${s.after}`);
  if (s.after) return tr('Add "{word}"', { word: s.after });
  if (s.before) return tr('Drop "{word}"', { word: s.before });
  return categoryName(s.category);
}

/** The words to use, for sentences such as: Try using "were" in your next recording. */
export const skillWords = (s: Pick<Skill, 'label' | 'before' | 'after' | 'category'>) => (s.label ? tr(s.label) : s.after || s.before);

const STATUS: Record<Shown, { text: string; color: string; bg: string }> = {
  mastered: { text: 'Mastered', color: colors.good, bg: colors.goodSoft },
  review: { text: 'Review due', color: colors.filler, bg: colors.fillerSoft },
  confident: { text: 'Confident', color: colors.vocab, bg: colors.vocabSoft },
  improving: { text: 'Improving', color: colors.good, bg: colors.goodSoft },
  learning: { text: 'Learning', color: colors.brand, bg: colors.brandSoft },
  discovered: { text: 'New', color: colors.grammar, bg: colors.grammarSoft },
};
export const statusLook = (s: Shown) => ({ ...STATUS[s], text: tr(STATUS[s].text) });

/** Which tokens of a sentence changed between the mistake and the fix: [from, to) for each side. */
export function diffRange(quote: string, fix: string): { before: [number, number]; after: [number, number] } | null {
  const c = changed(quote, fix);
  if (!c) return null;
  const b = normWords(quote);
  const a = normWords(fix);
  let p = 0;
  while (p < b.length && p < a.length && b[p] === a[p]) p++;
  return { before: [p, p + c.before.length], after: [p, p + c.after.length] };
}

export type Clip = { audio: string; start?: number; end?: number; exact: 'words' | 'sentence' | 'full' };

/**
 * The part of a session's recording to play for one mistake: the exact words when word times
 * exist, otherwise the sentence it was in, otherwise the whole recording. Null when there is no recording.
 */
export function clipFor(session: Session | undefined, span: Span | null | undefined, quote: string): Clip | null {
  if (!session?.audio) return null;
  if (span) return { audio: session.audio, start: span.start, end: span.end, exact: 'words' };
  const want = normWords(quote).join(' ');
  if (want && session.segments.length >= 2) {
    const seg = session.segments.find((g) => normWords(g.text).join(' ').includes(want));
    if (seg) return { audio: session.audio, start: seg.start, end: seg.end, exact: 'sentence' };
  }
  return { audio: session.audio, exact: 'full' };
}

export const exampleClip = (sessions: Session[], e: SkillExample | null | undefined) =>
  (e ? clipFor(sessions.find((s) => s.id === e.sessionId), e.span, e.quote) : null);

/** The sentence of a transcript that holds a phrase, for showing a use in context. */
export function sentenceWith(text: string, phrase: string): string {
  const want = normWords(phrase).join(' ');
  if (!want) return '';
  const parts = String(text || '').split(/(?<=[.!?\u061F])\s+/);
  const hit = parts.find((p) => ` ${normWords(p).join(' ')} `.includes(` ${want} `));
  return (hit || '').trim().slice(0, 240);
}
