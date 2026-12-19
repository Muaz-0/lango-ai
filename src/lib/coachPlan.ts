// Next Challenge: what to practice next, chosen from the learner's own spoken sessions.
// 1. Find weak spots in the latest session, with the evidence for each (counts from the transcript,
//    the timing, and the coach's corrections). Weak spots that keep coming back rank higher.
// 2. Build on the last challenge: move on to a harder stage only when the skill actually got better
//    (or stopped showing up), try a different exercise when it did not, and never raise the difficulty
//    while grammar or clarity are still shaky.
// Everything is worked out on the phone from saved sessions: no extra AI calls.
import { tr } from './i18n';
import { judge, measure, spokenHistory, type MetricKey, type Metrics, type Verdict } from './progress';
import { ideasFor } from './samples';
import { CONTEXTS, type ContextKey } from './theme';
import { asTarget, type Target } from './target';
import type { ChallengeTag, Session, Skill, Stage } from './types';

type WeakSkill = Exclude<Skill, 'levelup'>;
export type Weakness = { skill: WeakSkill; severity: number; why: string; recurring: number };

/** The coach's clarity score at or under this means sentences were hard to follow. */
const CLARITY_LOW = 6;

function evidence(s: Session, m: Metrics): Omit<Weakness, 'recurring'>[] {
  const out: Omit<Weakness, 'recurring'>[] = [];
  if (m.fillers >= 3 && m.fillersPer100 >= 3) {
    out.push({
      skill: 'fillers',
      severity: m.fillersPer100 / 3,
      why: m.topFiller && m.topFiller.count >= 2
        ? tr('You said "{word}" {n} times last session.', { word: m.topFiller.word, n: m.topFiller.count })
        : tr('You used {n} filler words last session.', { n: m.fillers }),
    });
  }
  if (m.repeated) {
    out.push({ skill: 'vocabulary', severity: 1 + (m.repeated.count / m.words) * 20, why: tr('You used "{word}" {n} times last session.', { word: m.repeated.word, n: m.repeated.count }) });
  } else if (m.wording >= 2) {
    out.push({ skill: 'vocabulary', severity: 1 + m.wordingPer100 / 3, why: tr('The coach suggested {n} better word choices last session.', { n: m.wording }) });
  }
  if (m.grammar >= 2 && m.grammarPer100 >= 1.5) {
    out.push({ skill: 'grammar', severity: (m.grammarPer100 / 2) * 1.15, why: tr('The coach found {n} grammar fixes last session.', { n: m.grammar }) });
  }
  const clarity = s.analysis.scores.clarity;
  if (s.analysis.improved && clarity <= CLARITY_LOW) {
    out.push({ skill: 'sentences', severity: (clarity <= 5 ? 1.5 : 1.1) * 1.15, why: tr('The coach rated your clarity {n}/10, so some sentences were hard to follow.', { n: clarity }) });
  } else if (m.sentenceLength > 35) {
    out.push({ skill: 'sentences', severity: 1.1, why: tr('Your sentences ran long: about {n} words each.', { n: m.sentenceLength }) });
  }
  if (m.longPauses != null && m.longPauses >= 2 && (m.pausesPerMin ?? 0) >= 1.5) {
    out.push({ skill: 'fluency', severity: (m.pausesPerMin ?? 0) / 1.5, why: tr('There were {n} pauses longer than 2 seconds.', { n: m.longPauses }) });
  } else if (m.restarts >= 3 && m.restartsPer100 >= 2) {
    out.push({ skill: 'fluency', severity: m.restartsPer100 / 2, why: tr('You restarted words {n} times, like "I I".', { n: m.restarts }) });
  }
  return out;
}

/** Weak spots in a session, biggest first. A weak spot also seen in the sessions before it ranks higher. */
export function weaknessesOf(s: Session, earlier: Session[]): Weakness[] {
  const before = earlier.slice(0, 2).map((x) => new Set(evidence(x, measure(x)).map((w) => w.skill)));
  return evidence(s, measure(s))
    .map((w) => {
      const recurring = before.filter((set) => set.has(w.skill)).length;
      return { ...w, recurring, severity: w.severity * (1 + 0.4 * recurring) };
    })
    .sort((a, b) => b.severity - a.severity);
}

/** Which measures show progress on each skill. */
const SKILL_METRICS: Record<WeakSkill, MetricKey[]> = {
  fillers: ['fillers'],
  vocabulary: ['variety', 'wording'],
  grammar: ['grammar'],
  sentences: ['grammar', 'wording'],
  fluency: ['pauses', 'restarts'],
};

/** Did the skill get better between two sessions? Better on any of its measures, and worse on none. */
export function skillVerdict(skill: Skill, before: Session, after: Session): Verdict | null {
  if (skill === 'levelup') return null;
  const b = measure(before);
  const a = measure(after);
  const vs = SKILL_METRICS[skill].map((k) => judge(k, b, a)).filter((v): v is Verdict => v != null);
  if (skill === 'vocabulary' && b.repeated) {
    // The word they leaned on: count how often it came back.
    const again = a.repeated?.word === b.repeated.word ? a.repeated.count / a.words : 0;
    vs.push(again < (b.repeated.count / b.words) * 0.6 ? 'better' : 'same');
  }
  if (skill === 'sentences') {
    const d = after.analysis.scores.clarity - before.analysis.scores.clarity;
    vs.push(d >= 1 ? 'better' : d <= -1 ? 'worse' : 'same');
  }
  if (!vs.length) return null;
  if (vs.includes('worse')) return vs.includes('better') ? 'same' : 'worse';
  return vs.includes('better') ? 'better' : 'same';
}

/* ------------------------------------------------------------------ */
/* Exercises                                                           */
/* ------------------------------------------------------------------ */

/** title: the exercise; desc: what to do; body: what it teaches. Each skill has two targeted exercises. */
type Exercise = { title: string; desc: string; body: string };
type Key = 'targeted-a' | 'targeted-b' | 'apply' | 'stretch';

const EXERCISES: Record<Skill, Partial<Record<Key, Exercise>>> = {
  fillers: {
    'targeted-a': { title: 'Pause instead of "{filler}"', desc: 'Talk for about a minute. Each time you feel "{filler}" coming, close your mouth and pause for a moment instead.', body: 'Short silent pauses sound calm and sure of yourself.' },
    'targeted-b': { title: 'Slow down, finish each sentence', desc: 'Speak a little slower than usual for about a minute, and finish each sentence before starting the next. Try for zero fillers.', body: 'Slowing down gives you time to think, so fillers drop away.' },
    apply: { title: 'Calm pauses on a new topic', desc: 'Keep your pausing habit on a new topic for about a minute and a half. Pause, do not fill.', body: 'Keeping the habit when the topic changes is what makes it stick.' },
    stretch: { title: 'Pressure test', desc: 'Answer as if someone important is listening. Speak for two minutes, pause instead of filling, and end with one clear final sentence.', body: 'Staying filler-free when it matters most.' },
  },
  vocabulary: {
    'targeted-a': { title: 'Retire "{word}"', desc: 'Talk for about a minute without saying "{word}". Each time you need it, pick a more exact word.', body: 'A wider range of words makes you sound precise and natural.' },
    'targeted-b': { title: 'Use your new words', desc: 'Talk for about a minute and use these words from your coach: {better}.', body: 'Words you say out loud a few times become words you actually use.' },
    apply: { title: 'Rich words, new topic', desc: 'Talk for about a minute and a half on a new topic. Use at least three words you do not usually say.', body: 'Reaching for new words in a new situation builds a bigger active vocabulary.' },
    stretch: { title: 'Paint the picture', desc: 'Speak for two minutes as if the listener cannot see what you describe. Choose exact, vivid words.', body: 'Precise words help people see what you mean.' },
  },
  grammar: {
    'targeted-a': { title: 'Make the fix yours', desc: 'Say your corrected sentence once. Then talk for about a minute and use the same pattern in at least three sentences of your own.', body: 'Using a corrected pattern in your own sentences makes it automatic.' },
    'targeted-b': { title: 'Short and correct', desc: 'Talk for about a minute in short, complete sentences. Check each one before you move on. Accuracy first, speed later.', body: 'Short sentences let you get the grammar right, then build up from there.' },
    apply: { title: 'Same rules, new story', desc: 'Talk for about a minute and a half on a new topic. Watch for the mistakes you fixed last time.', body: 'Correct grammar on a new topic shows the rule is really yours.' },
    stretch: { title: 'Longer answer, still accurate', desc: 'Give a two-minute answer with reasons and an example, and keep your grammar as careful as in short sentences.', body: 'Staying accurate in longer, more complex answers.' },
  },
  sentences: {
    'targeted-a': { title: 'Hear it, then say it your way', desc: 'Read or listen to your better version from last time. Then explain the same idea again in your own words, in clear sentences.', body: 'Copying the shape of a natural sentence, then making it your own.' },
    'targeted-b': { title: 'One idea per sentence', desc: 'Talk for about a minute. Say one idea per sentence: the main point first, then one detail.', body: 'Clear, simple sentences are easier to follow and to say.' },
    apply: { title: 'Point, reason, example', desc: 'Answer a new question in three parts: your point, one reason, and one example.', body: 'A simple structure makes any answer easy to follow.' },
    stretch: { title: 'Build an argument', desc: 'Speak for two minutes: your opinion, two reasons, an example, and a short conclusion.', body: 'Organizing a longer answer so people can follow every step.' },
  },
  fluency: {
    'targeted-a': { title: 'Keep it moving', desc: 'Talk for one minute about something you know very well. If a word is missing, describe it in other words instead of stopping.', body: 'Talking around a missing word keeps you going without long stops.' },
    'targeted-b': { title: 'Plan, then speak', desc: 'Take ten seconds to plan three points, then talk about them in order for about a minute without long stops.', body: 'A quick plan means you always know what comes next.' },
    apply: { title: 'Smooth on a new topic', desc: 'Talk for about a minute and a half on a new topic. Keep going, and connect your ideas with linking words.', body: 'Linking words carry you from one idea to the next.' },
    stretch: { title: 'Two minutes, no long stops', desc: 'Speak for two full minutes at a steady pace, connecting your ideas so there are no long silences.', body: 'Speaking smoothly for longer without losing your way.' },
  },
  levelup: {
    stretch: { title: 'Level up', desc: 'Take on a harder situation: speak for two minutes, give your answer a clear structure, and keep everything you have improved.', body: 'Holding your progress in a more demanding situation.' },
  },
};

const STEP: Record<Stage, 2 | 3 | 4> = { targeted: 2, apply: 3, stretch: 4 };
const MINUTES: Record<Stage, number> = { targeted: 2, apply: 3, stretch: 4 };
export const STEP_LABELS = ['Find your patterns', 'Targeted practice', 'Apply it', 'Level up'] as const;
export const SKILL_LABEL: Record<Skill, string> = {
  fillers: 'Filler words',
  vocabulary: 'Vocabulary',
  grammar: 'Grammar',
  sentences: 'Natural sentences',
  fluency: 'Fluency',
  levelup: 'Level up',
};

export type Plan = {
  skill: Skill;
  stage: Stage;
  variant: 'a' | 'b';
  step: 2 | 3 | 4;
  title: string;
  how: string;
  learn: string;
  /** Why this, from the learner's own last session. */
  why: string;
  /** How the plan follows from the last challenge, when there was one. */
  note: string | null;
  minutes: number;
  context: ContextKey;
  /** A speaking topic in the practiced language, and its meaning for other languages. */
  prompt: { text: string; en: string };
  /** Practiced-language text to say first: a grammar fix or the better version. */
  model: string | null;
  from: string;
  target: Target;
};

const CONTEXT_KEYS = CONTEXTS.map((c) => c.key) as ContextKey[];

function contextFor(stage: Stage, last: ContextKey): ContextKey {
  if (stage === 'targeted') return last;
  if (stage === 'stretch') return last === 'presentation' ? 'professional' : 'presentation';
  return CONTEXT_KEYS[(CONTEXT_KEYS.indexOf(last) + 1) % CONTEXT_KEYS.length];
}

function topicFor(target: Target, context: ContextKey, history: Session[]) {
  const ideas = ideasFor(target, context);
  const used = new Set(history.slice(0, 10).map((s) => s.challenge?.prompt).filter(Boolean));
  return ideas.find((i) => !used.has(i.text)) ?? ideas[history.length % ideas.length];
}

const next = (stage: Stage): Stage | null => (stage === 'targeted' ? 'apply' : stage === 'apply' ? 'stretch' : null);
const back = (stage: Stage): Stage => (stage === 'stretch' ? 'apply' : 'targeted');

/**
 * The next challenge after a spoken session (the latest one, or `fromId`). Null when there is no
 * spoken session in this language yet.
 */
export function planNext(sessions: Session[], target: Target, fromId?: string): Plan | null {
  const history = spokenHistory(sessions, target);
  const at = fromId ? history.findIndex((s) => s.id === fromId) : 0;
  const latest = history[at];
  if (!latest) return null;
  const earlier = history.slice(at + 1);
  const weak = weaknessesOf(latest, earlier);
  const shaky = latest.analysis.overall < 5 || weak.some((w) => (w.skill === 'grammar' || w.skill === 'sentences') && w.severity >= 2);
  const last: ChallengeTag | undefined = latest.challenge;

  let skill: Skill;
  let stage: Stage;
  let variant: 'a' | 'b' = 'a';
  let note: string | null = null;

  if (!last) {
    skill = weak[0]?.skill ?? 'levelup';
    stage = weak.length ? 'targeted' : 'stretch';
  } else {
    const base = sessions.find((s) => s.id === last.from);
    const stillWeak = weak.some((w) => w.skill === last.skill);
    const verdict = base ? skillVerdict(last.skill, base, latest) : null;
    const passed = last.skill === 'levelup' ? !weak.length : verdict === 'better' || (!stillWeak && verdict !== 'worse');
    if (passed) {
      const up = next(last.stage);
      if (up) {
        skill = last.skill;
        stage = up;
        note = tr(up === 'apply' ? 'You improved last time. Now use it in a new situation.' : 'Nice work. Time for a harder challenge.');
      } else {
        const fresh = weak.find((w) => w.skill !== last.skill) ?? weak[0];
        skill = fresh?.skill ?? 'levelup';
        stage = fresh ? 'targeted' : 'stretch';
        note = last.skill === 'levelup' ? null : tr('You made real progress on {skill}. On to the next focus.', { skill: tr(SKILL_LABEL[last.skill]) });
      }
    } else {
      skill = last.skill;
      stage = last.stage === 'targeted' ? 'targeted' : back(last.stage);
      variant = last.variant === 'a' ? 'b' : 'a';
      note = tr('This one takes practice. Here is a different way to work on it.');
    }
  }

  // Do not make it harder while the basics are still shaky.
  if (stage === 'stretch' && shaky) {
    stage = 'apply';
    if (skill === 'levelup') skill = weak[0]?.skill ?? 'sentences';
    note = tr("Let's build your basics a little more before making it harder.");
  }

  // Each skill needs something from the last session to point at; fall back to the other exercise when it is missing.
  const m = measure(latest);
  const coachWords = latest.analysis.vocabulary.map((v) => v.better).filter(Boolean).slice(0, 3);
  if (stage === 'targeted') {
    if (skill === 'fillers' && !m.topFiller) variant = 'b';
    if (skill === 'vocabulary' && variant === 'a' && !m.repeated) variant = 'b';
    if (skill === 'vocabulary' && variant === 'b' && !coachWords.length) variant = 'a';
    if (skill === 'grammar' && variant === 'a' && !latest.analysis.grammar.some((g) => g.fix)) variant = 'b';
    if (skill === 'sentences' && variant === 'a' && !latest.analysis.improved) variant = 'b';
  }
  const key: Key = stage === 'targeted' ? (`targeted-${variant}` as Key) : stage;
  const ex = EXERCISES[skill][key] ?? EXERCISES.levelup.stretch!;
  const vars = {
    filler: m.topFiller?.word ?? '',
    word: m.repeated?.word ?? '',
    better: coachWords.join(', '),
  };
  // The vocabulary exercise without a repeated word or coach words left: the general version.
  const vocabFallback = skill === 'vocabulary' && stage === 'targeted' && !m.repeated && !coachWords.length;
  const exercise = vocabFallback ? EXERCISES.vocabulary.apply! : ex;

  const w = weak.find((x) => x.skill === skill);
  const context = contextFor(stage, latest.context);
  const model = stage === 'targeted' && variant === 'a'
    ? skill === 'grammar' ? latest.analysis.grammar.find((g) => g.fix)?.fix ?? null : skill === 'sentences' ? latest.analysis.improved || null : null
    : null;

  return {
    skill,
    stage,
    variant,
    step: STEP[stage],
    title: tr(exercise.title, vars),
    how: tr(exercise.desc, vars),
    learn: tr(exercise.body, vars),
    why: w ? (w.recurring ? `${w.why} ${tr('It has come up in your earlier sessions too.')}` : w.why) : skill === 'levelup' ? tr('Nothing big stood out last session, so it is time for something harder.') : tr('You are building on what you practiced last time.'),
    note,
    minutes: MINUTES[stage],
    context,
    prompt: topicFor(target, context, history),
    model,
    from: latest.id,
    target,
  };
}

/** What gets saved with the session recorded for this plan. */
export const tagOf = (p: Plan): ChallengeTag => ({ skill: p.skill, stage: p.stage, variant: p.variant, from: p.from, prompt: p.prompt.text });

/** Weak spots in this session that also showed up in at least one of the two spoken sessions before it. */
export function recurringOf(s: Session, sessions: Session[]): Weakness[] {
  const history = spokenHistory(sessions, asTarget(s.target)).filter((x) => x.createdAt < s.createdAt);
  return weaknessesOf(s, history).filter((w) => w.recurring > 0);
}
