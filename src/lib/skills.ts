// The learner's long term profile: which mistakes keep coming back, what has been practiced, and
// what the evidence says about each one. Everything here is computed from saved sessions and saved
// practice answers only. Pure functions with no runtime imports, so the unit tests run them directly.
import type { Learning, Session, Skill, SkillAttempt, SkillCategory, SkillExample, SkillStatus, Span, Translated } from './types';

const DAY = 24 * 60 * 60 * 1000;
/** Days until the next review after each correct answer in a row. */
export const SCHEDULE = [1, 3, 7, 14, 30];
const MAX_EXAMPLES = 6;
const MAX_ATTEMPTS = 24;
/** Ordinary recordings where the right words were heard. They have their own short list, so they never push practice answers out. */
const MAX_REC = 6;
const MAX_FROM = 60;
const MAX_SEEN = 400;
/** A recording has to be this long before "the mistake did not come back" means anything. */
const MIN_WORDS = 30;
/** A filler becomes a habit worth tracking at this many in one recording. */
const FILLER_MIN = 3;

export const emptyLearning = (): Learning => ({ v: 1, skills: [], seen: [] });

export function normWords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u2019\u2018`]/g, "'")
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

const dayOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** True when `phrase` appears as a run of whole words. */
export function hasRun(words: string[], phrase: string[]): boolean {
  if (!phrase.length || phrase.length > words.length) return false;
  for (let i = 0; i + phrase.length <= words.length; i++) {
    let k = 0;
    while (k < phrase.length && words[i + k] === phrase[k]) k++;
    if (k === phrase.length) return true;
  }
  return false;
}

/** The words that differ between a mistake and its fix, without the words around them. */
export function changed(quote: string, fix: string): { before: string[]; after: string[] } | null {
  const b = normWords(quote);
  const a = normWords(fix);
  if (!b.length || !a.length || b.join(' ') === a.join(' ')) return null;
  let p = 0;
  while (p < b.length && p < a.length && b[p] === a[p]) p++;
  let s = 0;
  while (s < b.length - p && s < a.length - p && b[b.length - 1 - s] === a[a.length - 1 - s]) s++;
  return { before: b.slice(p, b.length - s), after: a.slice(p, a.length - s) };
}

/* ------------------------------------------------------------------ */
/* Which habit is this?                                                 */
/* ------------------------------------------------------------------ */

const CATEGORIES: SkillCategory[] = ['agreement', 'tense', 'article', 'preposition', 'structure', 'vocabulary', 'expression', 'clarity', 'filler', 'other'];
export const isCategory = (v: unknown): v is SkillCategory => CATEGORIES.includes(v as SkillCategory);

const ARTICLES = new Set(['a', 'an', 'the']);
const AGREE = new Set(['am', 'is', 'are', 'was', 'were', 'has', 'have', 'do', 'does', "don't", "doesn't", "isn't", "aren't", "wasn't", "weren't", "hasn't", "haven't"]);
const PREPS = new Set(['in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'about', 'into', 'over', 'under', 'since', 'during', 'between', 'through', 'after', 'before']);
const PAST: Record<string, string> = { go: 'went', eat: 'ate', see: 'saw', come: 'came', take: 'took', make: 'made', get: 'got', give: 'gave', say: 'said', tell: 'told', buy: 'bought', think: 'thought', find: 'found', know: 'knew', leave: 'left', feel: 'felt', meet: 'met', write: 'wrote', speak: 'spoke', have: 'had', do: 'did', is: 'was', are: 'were', run: 'ran', begin: 'began', bring: 'brought', teach: 'taught', drink: 'drank', drive: 'drove', forget: 'forgot', spend: 'spent', send: 'sent', sit: 'sat', stand: 'stood', sleep: 'slept', lose: 'lost', win: 'won', pay: 'paid', read: 'read', hear: 'heard', keep: 'kept', become: 'became', break: 'broke', choose: 'chose', fall: 'fell', fly: 'flew', grow: 'grew', hold: 'held', sell: 'sold', sing: 'sang', swim: 'swam', wear: 'wore', can: 'could', will: 'would' };

const isPastOf = (base: string, past: string) =>
  PAST[base] === past || (base.length > 2 && (past === `${base}ed` || past === `${base}d` || (base.endsWith('y') && past === `${base.slice(0, -1)}ied`)));

/** A best guess at the kind of mistake from the words alone, for sessions analysed before the coach named it. English only. */
export function guessCategory(before: string[], after: string[]): SkillCategory {
  const all = [...before, ...after];
  if (!all.length) return 'other';
  if (all.every((w) => ARTICLES.has(w))) return 'article';
  if (all.every((w) => AGREE.has(w))) return 'agreement';
  if (all.every((w) => PREPS.has(w))) return 'preposition';
  if (before.length === 1 && after.length === 1) {
    const [b] = before;
    const [a] = after;
    if (isPastOf(b, a) || isPastOf(a, b)) return 'tense';
    if (a === `${b}s` || b === `${a}s` || a === `${b}es` || b === `${a}es`) return 'agreement';
  }
  if (before.length > 1 && before.length === after.length && [...before].sort().join(' ') === [...after].sort().join(' ')) return 'structure';
  return 'other';
}

/** Broad tense habits get one learning target each, because the verb changes from sentence to sentence. */
const TENSE_LABELS: [RegExp, string, string][] = [
  [/present perfect/i, 'present-perfect', 'Present perfect'],
  [/past/i, 'past', 'Past tense'],
  [/future|going to|\bwill\b/i, 'future', 'Future forms'],
  [/continuous|progressive/i, 'continuous', 'Continuous forms'],
  [/conditional/i, 'conditional', 'Conditionals'],
];

const slug = (s: string) => normWords(s).slice(0, 5).join('-');

export type Keyed = { id: string; category: SkillCategory; before: string; after: string; label?: string };

/**
 * The learning target a correction belongs to. "We was playing", "They was working" and
 * "My friends was waiting" all change "was" to "were", so all three land on the same target.
 */
export function keyOf(target: string, item: { quote: string; fix: string; category?: string; rule?: string }, fallback: SkillCategory = 'other'): Keyed | null {
  const c = changed(item.quote, item.fix);
  if (!c) return null;
  const guessed = target === 'en' ? guessCategory(c.before, c.after) : 'other';
  const category: SkillCategory = isCategory(item.category) && item.category !== 'filler' ? item.category : guessed !== 'other' ? guessed : fallback;
  const before = c.before.join(' ');
  const after = c.after.join(' ');
  if (category === 'tense') {
    const hit = TENSE_LABELS.find(([re]) => re.test(item.rule || ''));
    const label = hit ?? (c.before.length === 1 && c.after.length === 1 && isPastOf(c.before[0], c.after[0]) ? TENSE_LABELS[1] : null);
    if (label) return { id: `${target}:tense:${label[1]}`, category, before, after, label: label[2] };
  }
  const small = c.before.length <= 3 && c.after.length <= 3;
  const key = small ? `${c.before.join('_') || '0'}>${c.after.join('_') || '0'}` : item.rule ? slug(item.rule) : `${slug(after)}`;
  return { id: `${target}:${category}:${key}`, category, before, after };
}

/* ------------------------------------------------------------------ */
/* Evidence and status                                                  */
/* ------------------------------------------------------------------ */

/**
 * What the evidence shows. One right answer is never mastery: that takes several different
 * practice sentences, answered right on more than one day and at least two days apart, plus a
 * correct use in an ordinary recording. Days and delay come from practice answers only.
 */
export function statusOf(s: Skill): SkillStatus {
  const delayed = s.firstRightAt != null && s.lastRightAt != null && s.lastRightAt - s.firstRightAt >= 2 * DAY;
  if (s.right >= 3 && s.rightPrompts.length >= 3 && s.rightDays.length >= 2 && s.usedRight >= 1 && s.streak >= 3 && delayed) return 'mastered';
  // Hearing the right words in ordinary recordings is not enough on its own: at least one practice answer is needed.
  if (s.streak >= 2 && s.right >= 1) return 'improving';
  if (s.attempts.length > 0 || s.from.length >= 2) return 'learning';
  return 'discovered';
}

export const isDue = (s: Skill, now: number) => s.reviewAt != null && s.reviewAt <= now;

export type Shown = 'mastered' | 'review' | 'confident' | 'improving' | 'learning' | 'discovered';
/** The one word shown on a card. The learner's own confidence is shown, but never as mastery. */
export function shownStatus(s: Skill, now: number): Shown {
  if (s.status === 'mastered') return 'mastered';
  if (isDue(s, now) && s.attempts.length > 0) return 'review';
  if (s.confidentAt && s.confidentAt >= s.lastAt) return 'confident';
  return s.status;
}

const WEIGHT: Record<SkillCategory, number> = { agreement: 1.6, tense: 1.6, structure: 1.5, clarity: 1.2, preposition: 1.1, article: 1, other: 1, vocabulary: 0.9, expression: 0.8, filler: 0.8 };

/** How much this target deserves practice now: how often, how recently, how much it matters, and whether it persists. */
export function priority(s: Skill, now: number): number {
  const age = now - s.lastAt;
  const recency = age <= 3 * DAY ? 2 : age <= 7 * DAY ? 1.2 : age <= 30 * DAY ? 0.5 : 0;
  let p = Math.min(3, Math.log2(1 + s.count)) + (s.from.length >= 2 ? 1.5 : 0) + recency + WEIGHT[s.category] + s.relapses;
  p -= Math.min(2.5, s.streak * 0.8);
  if (isDue(s, now) && s.attempts.length > 0) p += 1.5;
  if (s.status === 'mastered') p -= 5;
  else if (s.confidentAt && s.confidentAt >= s.lastAt && !isDue(s, now)) p -= 1;
  return Math.round(p * 100) / 100;
}

function touch(s: Skill, now: number): Skill {
  const status = statusOf(s);
  return { ...s, status, masteredAt: status === 'mastered' ? s.masteredAt ?? now : undefined, updatedAt: now };
}

/** Newest first. Practice answers and ordinary recordings are capped separately. */
function capAttempts(list: SkillAttempt[]): SkillAttempt[] {
  let rec = 0;
  let other = 0;
  return list.filter((a) => (a.via === 'recording' ? ++rec <= MAX_REC : ++other <= MAX_ATTEMPTS));
}

/** A correct use. `practice` is false for an ordinary recording: it keeps the streak going but adds no practice day. */
function right(s: Skill, at: number, promptKey: string | null, practice = true): Skill {
  const step = Math.min(SCHEDULE.length - 1, s.streak);
  return {
    ...s,
    streak: s.streak + 1,
    firstRightAt: practice ? Math.min(s.firstRightAt ?? at, at) : s.firstRightAt,
    lastRightAt: practice ? Math.max(s.lastRightAt || 0, at) : s.lastRightAt,
    rightPrompts: promptKey && !s.rightPrompts.includes(promptKey) ? [promptKey, ...s.rightPrompts].slice(0, 12) : s.rightPrompts,
    rightDays: !practice || s.rightDays.includes(dayOf(at)) ? s.rightDays : [dayOf(at), ...s.rightDays].slice(0, 12),
    step,
    reviewAt: at + SCHEDULE[step] * DAY,
  };
}

/** A mistake (in practice or in a recording): the streak ends and the review comes back tomorrow. */
function wrong(s: Skill, at: number): Skill {
  return { ...s, relapses: s.relapses + (s.streak > 0 ? 1 : 0), streak: 0, step: 0, reviewAt: at + DAY };
}

const promptKey = (a: SkillAttempt) => (a.via === 'repeat' ? `repeat:${slug(a.answer)}` : slug(a.prompt || a.answer));

/** Saves one practice answer on its learning target. Returns the same object when the target is unknown. */
export function recordAttempt(l: Learning, skillId: string, a: SkillAttempt, now = Date.now()): Learning {
  const i = l.skills.findIndex((s) => s.id === skillId);
  if (i < 0) return l;
  let s = l.skills[i];
  s = { ...s, attempts: capAttempts([a, ...s.attempts.filter((x) => x.id !== a.id)]), right: s.right + (a.ok ? 1 : 0), wrong: s.wrong + (a.ok ? 0 : 1) };
  s = a.ok ? right(s, a.at, promptKey(a)) : wrong(s, a.at);
  const skills = l.skills.slice();
  skills[i] = touch(s, now);
  return { ...l, skills };
}

/** The learner says they feel confident. Kept as their own signal; the status still follows the evidence. */
export function setConfident(l: Learning, skillId: string, now = Date.now()): Learning {
  return { ...l, skills: l.skills.map((s) => (s.id === skillId ? { ...s, confidentAt: now, updatedAt: now } : s)) };
}

export const inPlan = (s: Skill) => (s.planAt || 0) > (s.planOffAt || 0);

/** Adds targets to the learner's training plan, or takes them out. Nothing about the learning itself changes. */
export function setPlanned(l: Learning, ids: string[], on: boolean, now = Date.now()): Learning {
  const pick = new Set(ids);
  // Always later than the choice it replaces, even when the other device's clock runs ahead.
  return { ...l, skills: l.skills.map((s) => (pick.has(s.id) && inPlan(s) !== on ? { ...s, ...(on ? { planAt: Math.max(now, (s.planOffAt || 0) + 1) } : { planOffAt: Math.max(now, s.planAt || 0) }), updatedAt: now } : s)) };
}

/** The plan in one language: what is still to be worked on, the most pressing first. Mastered ones leave it. */
export function planOf(l: Learning, target: string, now = Date.now()): Skill[] {
  return l.skills.filter((s) => s.target === target && s.status !== 'mastered' && inPlan(s)).sort((a, b) => fillerLast(a, b) || priority(b, now) - priority(a, now));
}

/** Filler words are practised by recording, not on a card, so they come after the others. */
const fillerLast = (a: Skill, b: Skill) => Number(a.category === 'filler') - Number(b.category === 'filler');

/** Of the mistakes heard in the last 30 days and not yet mastered, the ones repeated in most recordings. */
export function recurring(l: Learning, target: string, now = Date.now(), max = 4): Skill[] {
  return l.skills
    .filter((s) => s.target === target && s.status !== 'mastered' && now - s.lastAt <= 30 * DAY)
    .sort((a, b) => fillerLast(a, b) || b.from.length - a.from.length || b.count - a.count || priority(b, now) - priority(a, now))
    .slice(0, max);
}

/** Keeps an explanation with its target. It does not touch updatedAt: nothing about the learning changed. */
export function setWhy(l: Learning, skillId: string, why: Translated): Learning {
  return { ...l, skills: l.skills.map((s) => (s.id === skillId ? { ...s, why } : s)) };
}

/**
 * Recordings of practice answers that fell off the end of the list, so the caller can delete the files.
 * A fix said back in Paragraph Mastery ("repeat") is never listed: that file belongs to the paragraph's
 * own before and after, which is still using it. A sentence said back on a practice card is also a
 * "repeat", but its file ("card-...") belongs to nothing else, so it is listed.
 */
const ownedByCard = (ref: string) => /(^|[:/])card-/.test(ref);
export function droppedAudio(before: Learning, after: Learning): string[] {
  const kept = new Set<string>();
  for (const s of after.skills) for (const a of s.attempts) if (a.audio) kept.add(a.audio);
  const out: string[] = [];
  for (const s of before.skills) for (const a of s.attempts) if (a.audio && a.via !== 'recording' && (a.via !== 'repeat' || ownedByCard(a.audio)) && !kept.has(a.audio)) out.push(a.audio);
  return out;
}

/* ------------------------------------------------------------------ */
/* Reading a session                                                    */
/* ------------------------------------------------------------------ */

function newSkill(k: Keyed, target: Skill['target'], at: number, rule?: string): Skill {
  return {
    id: k.id, target, category: k.category, before: k.before, after: k.after, label: k.label, rule: rule || undefined,
    examples: [], count: 0, from: [], firstAt: at, lastAt: at, attempts: [], right: 0, wrong: 0, usedRight: 0, streak: 0, relapses: 0,
    rightPrompts: [], rightDays: [], confidentAt: null, status: 'discovered', step: 0, reviewAt: null, updatedAt: at,
  };
}

/** Where a run of words was said, from the session's word times. Null when it cannot be found exactly. */
function spanOf(s: Session, phrase: string[]): Span | null {
  const words = s.words;
  if (!words?.length || !phrase.length) return null;
  const said = words.map((w) => normWords(w.w)[0] || '');
  for (let i = 0; i + phrase.length <= said.length; i++) {
    let k = 0;
    while (k < phrase.length && said[i + k] === phrase[k]) k++;
    if (k === phrase.length) return { start: words[i].s, end: words[i + k - 1].e };
  }
  return null;
}

type Found = { key: Keyed; example: SkillExample; rule?: string; times: number };

/** Every trackable mistake in one session, each mapped to its learning target. */
export function mistakesIn(s: Session): Found[] {
  const target = s.target || 'en';
  const out: Found[] = [];
  const a = s.analysis;
  for (const g of a?.grammar || []) {
    const key = keyOf(target, g);
    if (key) out.push({ key, rule: g.rule, times: 1, example: { sessionId: s.id, at: s.createdAt, quote: g.quote, fix: g.fix, why: g.explanation || '', span: g.span ?? null, kind: 'grammar' } });
  }
  for (const v of a?.vocabulary || []) {
    const key = keyOf(target, { quote: v.quote, fix: v.better, category: v.category || 'vocabulary', rule: v.rule }, 'vocabulary');
    if (key) out.push({ key, rule: v.rule, times: 1, example: { sessionId: s.id, at: s.createdAt, quote: v.quote, fix: v.better, why: v.explanation || '', span: spanOf(s, normWords(v.quote)), kind: 'vocabulary' } });
  }
  for (const f of a?.fillers || []) {
    if (!f.word || (f.count || 0) < FILLER_MIN) continue;
    const word = normWords(f.word).join(' ');
    if (!word) continue;
    out.push({ key: { id: `${target}:filler:${word.replace(/ /g, '_')}`, category: 'filler', before: word, after: '' }, times: f.count, example: { sessionId: s.id, at: s.createdAt, quote: f.word, fix: '', why: '', span: spanOf(s, normWords(f.word)), kind: 'filler' } });
  }
  return out;
}

const own = (s: Session) => s.source !== 'sample';

/** Words too common to prove anything when they stand next to the target ("to the" is in every recording). */
const WEAK = new Set(['and', 'but', 'or', 'so', 'then', 'that', 'this', 'it', 'very', 'really', 'just']);
const weak = (w: string) => ARTICLES.has(w) || PREPS.has(w) || WEAK.has(w);

/** The corrected word with a neighbour from the learner's own sentence: "we were", "were playing", "the park". */
function pairsIn(e: SkillExample): string[][] {
  const b = normWords(e.quote);
  const a = normWords(e.fix);
  let p = 0;
  while (p < b.length && p < a.length && b[p] === a[p]) p++;
  let t = 0;
  while (t < b.length - p && t < a.length - p && b[b.length - 1 - t] === a[a.length - 1 - t]) t++;
  const end = a.length - t;
  if (end - p !== 1) return [];
  const out: string[][] = [];
  if (p > 0 && !weak(a[p - 1])) out.push([a[p - 1], a[p]]);
  if (end < a.length && !weak(a[end])) out.push([a[p], a[end]]);
  return out;
}

/**
 * Did the learner use this target correctly in this recording? Only the words can be checked here, so the
 * rule is strict. Several words ("have been") are evidence anywhere. A single word ("the", "were") is in
 * almost every recording, so it counts only next to a word from one of the learner's own sentences
 * ("we were", "the park"), or in the recording the learner made for this target. Broad habits (a whole tense) count only
 * in the recording made for them, and only when one of the corrected forms was really said.
 */
function usedRight(sk: Skill, s: Session, words: string[]): string[] | null {
  const mine = s.skillId === sk.id;
  const phrase = normWords(sk.after);
  if (sk.label) {
    if (!mine) return null;
    for (const e of sk.examples) {
      const c = changed(e.quote, e.fix);
      if (c?.after.length && hasRun(words, c.after)) return c.after;
    }
    return phrase.length && hasRun(words, phrase) ? phrase : null;
  }
  if (!phrase.length) return null;
  if (phrase.length >= 2 || mine) return hasRun(words, phrase) ? phrase : null;
  for (const e of sk.examples) for (const pair of pairsIn(e)) if (pair.includes(phrase[0]) && hasRun(words, pair)) return pair;
  return null;
}

/**
 * Adds one session to the profile: mistakes are grouped onto their learning targets, and targets
 * that did not come back in a long enough, AI checked recording get a correct use.
 * Safe to call again for the same session (after a new analysis): nothing is counted twice.
 */
export function ingest(l: Learning, s: Session, now = Date.now()): Learning {
  if (!s || !own(s) || !s.analysis) return l;
  const target = s.target || 'en';
  const at = s.createdAt;
  const byId = new Map(l.skills.map((x) => [x.id, x] as const));
  const hit = new Set<string>();
  const changedIds = new Set<string>();
  // This recording was read before and has now been analysed again (the full AI coaching after the on-device check).
  const reread = l.seen.includes(s.id);
  const found = mistakesIn(s);

  for (const f of found) {
    let sk = byId.get(f.key.id) ?? newSkill(f.key, target, at, f.rule);
    const firstTimeHere = !sk.from.includes(s.id);
    // Read from this session before (it was analysed again): nothing new to count.
    const known = sk.examples.some((e) => e.sessionId === s.id && e.quote === f.example.quote);
    if (known) { hit.add(sk.id); continue; }
    if (reread && !firstTimeHere) {
      // The same thing the learner said, quoted differently by the new analysis: swap the sentence, count nothing.
      const quotes = new Set(found.filter((x) => x.key.id === sk.id).map((x) => x.example.quote));
      const kept = sk.examples.filter((e) => e.sessionId !== s.id || quotes.has(e.quote));
      sk = { ...sk, examples: [f.example, ...kept].sort((x, y) => y.at - x.at).slice(0, MAX_EXAMPLES) };
      byId.set(sk.id, sk);
      hit.add(sk.id);
      changedIds.add(sk.id);
      continue;
    }
    sk = {
      ...sk,
      count: sk.count + f.times,
      examples: [f.example, ...sk.examples].slice(0, MAX_EXAMPLES),
      // The newest words are the ones to practice (a broad habit changes verb each time).
      before: at >= sk.lastAt ? f.key.before : sk.before,
      after: at >= sk.lastAt ? f.key.after : sk.after,
      rule: sk.rule || f.rule || undefined,
      firstAt: Math.min(sk.firstAt, at),
      lastAt: Math.max(sk.lastAt, at),
    };
    if (firstTimeHere) {
      sk = { ...sk, from: [s.id, ...sk.from].slice(0, MAX_FROM) };
      // It came back after practice or after a clean recording: the streak ends and review is due soon.
      // An older recording that only arrives now (from another device) is not a relapse.
      const lastTry = sk.attempts.reduce((m, x) => Math.max(m, x.at), 0);
      if ((sk.streak > 0 || sk.attempts.length > 0) && at > lastTry) sk = wrong(sk, at);
    }
    byId.set(sk.id, sk);
    hit.add(sk.id);
    changedIds.add(sk.id);
  }

  // The AI coach looked again and no longer reports a mistake the first, on-device check guessed at:
  // take this recording's evidence back, and drop the target if nothing else supports it.
  if (reread && s.analysis.engine === 'ai') {
    for (const sk of [...byId.values()]) {
      if (hit.has(sk.id) || sk.category === 'filler' || !sk.from.includes(s.id)) continue;
      const next = withoutSession(sk, s.id, true);
      if (next) { byId.set(next.id, next); changedIds.add(next.id); } else byId.delete(sk.id);
    }
  }

  // Correct use: a real recording, long enough, checked by the AI coach, where the right words were
  // said and this mistake was not flagged. Fillers are counted on the device, so any engine will do.
  const words = normWords(s.transcript);
  const longEnough = words.length >= MIN_WORDS;
  // Only something the learner really said out loud in a recording counts, not typed text or a chat.
  if (longEnough && s.source === 'voice') {
    for (const sk of [...byId.values()]) {
      if (sk.target !== target || hit.has(sk.id) || sk.firstAt >= at) continue;
      if (sk.attempts.some((x) => x.via === 'recording' && x.sessionId === s.id)) continue;
      let ok = false;
      let phrase: string[] = [];
      if (sk.category === 'filler') {
        const n = (s.analysis.fillers || []).find((f) => normWords(f.word).join(' ') === sk.before)?.count || 0;
        ok = n <= 1;
      } else if (s.analysis.engine === 'ai') {
        const said = usedRight(sk, s, words);
        ok = !!said;
        phrase = said || [];
      }
      if (!ok) continue;
      const attempt: SkillAttempt = { id: `rec-${s.id}`, at, via: 'recording', ok: true, answer: '', sessionId: s.id, span: phrase.length ? spanOf(s, phrase) : null };
      let next: Skill = { ...sk, usedRight: sk.usedRight + 1, attempts: capAttempts([attempt, ...sk.attempts].sort((x, y) => y.at - x.at)) };
      next = settle(right(next, at, null, false));
      byId.set(next.id, next);
      changedIds.add(next.id);
    }
  }

  if (!changedIds.size && byId.size === l.skills.length && l.seen.includes(s.id)) return l;
  const skills = [...byId.values()].map((x) => (changedIds.has(x.id) ? touch(x, now) : x));
  const seen = l.seen.includes(s.id) ? l.seen : [s.id, ...l.seen].slice(0, MAX_SEEN);
  return { v: 1, skills, seen };
}

/**
 * Builds the profile for someone who already has sessions (the first time this version opens). Oldest first.
 * Each target is stamped with the time of its recording, not with "now": a device that only rebuilt old
 * history must never look newer than a device where the learner really practiced.
 */
export function buildLearning(sessions: Session[], base: Learning = emptyLearning()): Learning {
  let l = base;
  const seen = new Set(l.seen);
  for (const s of [...sessions].sort((a, b) => a.createdAt - b.createdAt)) if (!seen.has(s.id)) l = ingest(l, s, s.createdAt);
  return l;
}

/** True when a saved session has not been read into the profile yet. Cheap: one pass, no analysis. */
export function needsBuild(sessions: Session[], l: Learning | undefined): boolean {
  const seen = new Set(l?.seen || []);
  return sessions.some((s) => own(s) && !!s.analysis && !seen.has(s.id));
}

/**
 * Takes one recording's sentences out of a target. `uncount` also takes back what it added to the count
 * (used when the AI coach withdrew the mistake). Returns null when nothing supports the target any more.
 */
function withoutSession(sk: Skill, sessionId: string, uncount: boolean): Skill | null {
  const gone = sk.examples.filter((e) => e.sessionId === sessionId).length;
  const next: Skill = {
    ...sk,
    examples: sk.examples.filter((e) => e.sessionId !== sessionId),
    from: sk.from.filter((x) => x !== sessionId),
    attempts: sk.attempts.filter((a) => !(a.via === 'recording' && a.sessionId === sessionId)),
    count: uncount ? Math.max(0, sk.count - Math.max(1, gone)) : sk.count,
  };
  const practiced = next.attempts.some((a) => a.via !== 'recording');
  if (!next.examples.length && !practiced) return null;
  return next;
}

/**
 * The learner deleted a recording: its sentences leave the learning profile too. What was practiced
 * afterwards stays, and so does the fact that the mistake happened (the count), without the words.
 */
export function forgetSession(l: Learning, sessionId: string, now = Date.now()): Learning {
  let changedAny = false;
  const skills: Skill[] = [];
  for (const sk of l.skills) {
    const touched = sk.from.includes(sessionId) || sk.examples.some((e) => e.sessionId === sessionId) || sk.attempts.some((a) => a.sessionId === sessionId);
    if (!touched) { skills.push(sk); continue; }
    changedAny = true;
    const next = withoutSession(sk, sessionId, false);
    if (next) skills.push(touch(settle(next), now));
  }
  return changedAny ? { ...l, skills } : l;
}

/* ------------------------------------------------------------------ */
/* What the Practice tab shows                                          */
/* ------------------------------------------------------------------ */

export type Board = { top: Skill[]; today: Skill[]; due: Skill[]; improving: Skill[]; mastered: Skill[]; next: Skill | null; total: number };

/** The Practice dashboard for one practice language. Sorting a short list: cheap enough to run on every open. */
export function board(l: Learning, target: string, now = Date.now()): Board {
  const mine = l.skills.filter((s) => s.target === target);
  const open = mine.filter((s) => s.status !== 'mastered').sort((a, b) => priority(b, now) - priority(a, now));
  const due = open.filter((s) => isDue(s, now) && s.attempts.length > 0);
  const top = open.filter((s) => s.status !== 'improving').slice(0, 5);
  return {
    top,
    today: open.slice(0, 3),
    due,
    improving: open.filter((s) => s.status === 'improving'),
    mastered: mine.filter((s) => s.status === 'mastered').sort((a, b) => (b.masteredAt || 0) - (a.masteredAt || 0)),
    next: open[0] ?? null,
    total: mine.length,
  };
}

/** Why the next target was picked, as English text with {vars} for the screen to translate. */
export function whyNext(s: Skill, now: number): { text: string; vars: Record<string, string | number> } {
  if (isDue(s, now) && s.attempts.length > 0) return { text: 'It is time to check that you still remember this one.', vars: {} };
  if (s.relapses > 0) return { text: 'It came back after you practiced it, so it needs one more round.', vars: {} };
  if (s.from.length >= 2) return { text: 'You made this mistake in {n} different recordings.', vars: { n: s.from.length } };
  if (now - s.lastAt <= 3 * DAY) return { text: 'It is from one of your latest recordings.', vars: {} };
  return { text: 'It is the habit that matters most in your recordings so far.', vars: {} };
}

/** Before and after in the learner's own voice: the first recorded mistake, and the latest correct recording. */
export function beforeAfter(s: Skill): { before: SkillExample | null; after: SkillAttempt | null } {
  const before = [...s.examples].reverse().find((e) => e.kind !== 'filler' || e.span) ?? s.examples[s.examples.length - 1] ?? null;
  const after = s.attempts.find((a) => a.ok && (a.audio || (a.via === 'recording' && a.sessionId))) ?? null;
  return { before, after };
}

/** One mistake card the learner said out loud today: one sentence, not one habit. */
export type TodayCard = { key: string; skill: Skill; quote: string | null; fix: string; before: SkillExample | null; tries: number; fixed: boolean; firstTry: boolean; after: SkillAttempt | null; at: number };

/**
 * The cards practised on the day of `now`, oldest first, from the tries that are stored. Nothing is guessed:
 * a card is the sentence its tries were for, it counts as fixed only if a try of that day was heard right, and
 * "first try" only if the day's first try was. A try saved before the sentence was kept with it shows what was
 * heard, and a "before" only when one of the target's mistakes has exactly that correction.
 */
export function todayCards(skills: Skill[], now: number): TodayCard[] {
  const day = dayOf(now);
  const same = (x: string, y: string) => normWords(x).join(' ') === normWords(y).join(' ');
  const out: TodayCard[] = [];
  for (const s of skills) {
    const groups = new Map<string, SkillAttempt[]>();
    for (const a of s.attempts) {
      if (a.via !== 'repeat' || dayOf(a.at) !== day) continue;
      // Without the sentence, only a right try says which sentence it was; a miss alone cannot be placed.
      const fix = a.card?.fix ?? (a.ok ? a.answer : '');
      const k = normWords(fix).join(' ');
      if (!k) continue;
      groups.set(k, [...(groups.get(k) ?? []), a]);
    }
    for (const [k, list] of groups) {
      const tries = list.sort((x, y) => x.at - y.at);
      const right = tries.filter((a) => a.ok);
      const card = tries.find((a) => a.card)?.card;
      const before = s.examples.find((e) => (card ? same(e.quote, card.quote) : !!e.fix && same(e.fix, tries[0].answer))) ?? null;
      out.push({ key: `${s.id}|${k}`, skill: s, quote: card?.quote ?? before?.quote ?? null, fix: card?.fix ?? before?.fix ?? tries[0].answer, before, tries: tries.length, fixed: right.length > 0, firstTry: tries[0].ok, after: [...right].reverse().find((a) => a.audio) ?? null, at: tries[0].at });
    }
  }
  return out.sort((x, y) => x.at - y.at);
}

/* ------------------------------------------------------------------ */
/* Two devices                                                          */
/* ------------------------------------------------------------------ */

/** Recordings stay on the device that made them. */
export function learningForUpload(l: Learning | undefined): Learning | undefined {
  if (!l) return l;
  return { ...l, skills: l.skills.map((s) => ({ ...s, attempts: s.attempts.map((a) => (a.audio ? { ...a, audio: null } : a)) })) };
}

const union = <T,>(a: T[], b: T[], max: number) => [...new Set([...a, ...b])].slice(0, max);
const least = (a?: number, b?: number) => (a == null ? b : b == null ? a : Math.min(a, b));
const most = (a?: number | null, b?: number | null) => (a == null ? b ?? undefined : b == null ? a : Math.max(a, b));

/**
 * Works the streak and the next review out again from the answers that are kept, newest first.
 * A right answer counts only if no mistake was recorded after it.
 */
function settle(s: Skill): Skill {
  let streak = 0;
  for (const a of s.attempts) {
    if (!a.ok || (s.examples.length > 0 && a.at <= s.lastAt)) break;
    streak++;
  }
  // Long streaks outlive the short list of kept answers: never cut one that is still unbroken.
  if (streak === s.attempts.length && s.streak > streak && streak > 0) streak = s.streak;
  const latest = s.attempts[0];
  const step = streak > 0 ? Math.min(SCHEDULE.length - 1, streak - 1) : 0;
  const reviewAt = streak > 0 && latest ? latest.at + SCHEDULE[step] * DAY : latest ? Math.max(latest.at, s.lastAt) + DAY : s.reviewAt;
  return { ...s, streak, step, reviewAt };
}

/** One target, known on both devices: everything either device recorded is kept, nothing is replaced. */
function mergeSkill(mine: Skill, theirs: Skill): Skill {
  const words = theirs.lastAt > mine.lastAt ? theirs : mine;
  const tries = new Map<string, SkillAttempt>();
  for (const a of theirs.attempts) tries.set(a.id, a);
  // This device's copy wins, because only it knows where its own recording is.
  for (const a of mine.attempts) tries.set(a.id, a.audio || !tries.get(a.id)?.audio ? a : tries.get(a.id)!);
  const attempts = capAttempts([...tries.values()].sort((x, y) => y.at - x.at));
  const said = new Map<string, SkillExample>();
  for (const e of [...theirs.examples, ...mine.examples]) said.set(`${e.sessionId}|${e.quote}`, e);
  const onlyTheirs = theirs.from.filter((x) => !mine.from.includes(x)).length;
  const onlyMine = mine.from.filter((x) => !theirs.from.includes(x)).length;
  const practice = attempts.filter((a) => a.via !== 'recording');
  const merged: Skill = {
    ...mine,
    before: words.before, after: words.after, label: words.label ?? mine.label ?? theirs.label, rule: mine.rule || theirs.rule,
    examples: [...said.values()].sort((x, y) => y.at - x.at).slice(0, MAX_EXAMPLES),
    from: union(mine.from, theirs.from, MAX_FROM),
    // Recordings one device has and the other does not were each counted at least once.
    count: Math.max(mine.count + onlyTheirs, theirs.count + onlyMine),
    firstAt: Math.min(mine.firstAt, theirs.firstAt),
    lastAt: Math.max(mine.lastAt, theirs.lastAt),
    attempts,
    right: Math.max(mine.right, theirs.right, practice.filter((a) => a.ok).length),
    wrong: Math.max(mine.wrong, theirs.wrong, practice.filter((a) => !a.ok).length),
    usedRight: Math.max(mine.usedRight, theirs.usedRight, attempts.length - practice.length),
    streak: Math.max(mine.streak, theirs.streak),
    relapses: Math.max(mine.relapses, theirs.relapses),
    rightPrompts: union(mine.rightPrompts, theirs.rightPrompts, 12),
    rightDays: union(mine.rightDays, theirs.rightDays, 12),
    firstRightAt: least(mine.firstRightAt, theirs.firstRightAt),
    lastRightAt: most(mine.lastRightAt, theirs.lastRightAt),
    confidentAt: most(mine.confidentAt, theirs.confidentAt) ?? null,
    why: mine.why ?? theirs.why,
    planAt: most(mine.planAt, theirs.planAt),
    planOffAt: most(mine.planOffAt, theirs.planOffAt),
    reviewAt: most(mine.reviewAt, theirs.reviewAt) ?? null,
  };
  const settled = settle(merged);
  const status = statusOf(settled);
  return { ...settled, status, masteredAt: status === 'mastered' ? least(mine.masteredAt, theirs.masteredAt) ?? Math.max(mine.updatedAt, theirs.updatedAt) : undefined, updatedAt: Math.max(mine.updatedAt || 0, theirs.updatedAt || 0) };
}

/**
 * Joins the profiles of two devices. Per target, the answers, sentences and counts of both are kept:
 * a device with older data can never erase practice done on another one. This device keeps its own recordings.
 */
export function mergeLearning(local: Learning | undefined, remote: Learning | undefined): Learning | undefined {
  if (!remote) return local;
  if (!local) return remote;
  const byId = new Map(local.skills.map((s) => [s.id, s] as const));
  for (const r of remote.skills) {
    const mine = byId.get(r.id);
    byId.set(r.id, mine ? mergeSkill(mine, r) : r);
  }
  return { v: 1, skills: [...byId.values()], seen: union(local.seen, remote.seen, MAX_SEEN) };
}
