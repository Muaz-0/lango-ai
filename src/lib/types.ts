import type { ContextKey } from './theme';
import type { Target, Variety } from './target';
import type { Word } from './words';
import type { VoiceId, VoiceNote } from './voiceId';

export type { Word };
/** Where something was said in the recording, in seconds. */
export type Span = { start: number; end: number };

export type Segment = { start: number; end: number; text: string; confidence?: number | null };

export type FillerCount = { word: string; count: number };
/** What kind of habit a correction belongs to, so the same habit is recognised across sessions. */
export type SkillCategory = 'agreement' | 'tense' | 'article' | 'preposition' | 'structure' | 'vocabulary' | 'expression' | 'clarity' | 'filler' | 'other';
/** A sentence in the learner's native language, asked for once and then kept. */
export type Translated = { lang: string; text: string; /** The sentence that was translated or explained. */ src?: string };
export type GrammarItem = { quote: string; issue: string; fix: string; explanation: string; time: number | null; span?: Span | null; category?: SkillCategory; rule?: string; tr?: Translated };
export type VocabItem = { quote: string; better: string; explanation: string; time: number | null; category?: SkillCategory; rule?: string };
export type PronItem = { word: string; tip: string; time: number | null };

export type Analysis = {
  overall: number;
  level: string | null;
  scores: { grammar: number; vocabulary: number; fluency: number; clarity: number };
  summary: string;
  fillers: FillerCount[];
  grammar: GrammarItem[];
  vocabulary: VocabItem[];
  pronunciation: PronItem[];
  strengths: string[];
  nextStep: string;
  improved: string;
  /** Arabic practice only: the better version in Latin letters, and what it means. */
  romanized?: string;
  meaning?: string;
  engine: 'ai' | 'offline';
  /** Other ways to say the learner's own sentences, correct ones included. */
  rephrase?: Rephrase[];
};

export type RephraseStyle = 'natural' | 'professional' | 'shorter' | 'vocabulary' | 'fluent' | 'everyday';
export type Rephrase = { quote: string; options: { style: RephraseStyle; text: string }[] };

export type Session = {
  id: string;
  createdAt: number;
  context: ContextKey;
  /** talk: a conversation with the live coach. */
  source: 'voice' | 'text' | 'sample' | 'talk';
  /** Heard by the Live Coach while it was on (not a take started with the Record button). Optional: older sessions have none. */
  live?: boolean;
  durationSec: number | null;
  transcript: string;
  segments: Segment[];
  wordCount: number;
  analysis: Analysis;
  /** Language practiced. Older sessions have none and are English. */
  target?: Target;
  variety?: Variety;
  /** The learner's own recording, kept on this device (see audioStore). */
  audio?: string | null;
  /** Every spoken word with its time, so a mistake can be played back exactly. */
  words?: Word[];
  /** Learning Loop: a second recording aimed at one better word or one filler. Kept inside this session, never a new one. */
  retry?: Retry;
  /** Set when the full AI coaching failed and this session shows the on-device check instead. */
  aiError?: { message: string; ref?: string } | null;
  /** The learning target this recording was made for (after "I'm confident" in Practice). */
  skillId?: string;
  /** The language the explanations were written in. Older sessions have none (the app language then). */
  explainedIn?: string;
  /** Voice recognition was on for this recording: whether the learner's voice was found, and what was left out. */
  voiceId?: VoiceNote;
};

/**
 * What a Learning Loop second attempt works on. Grammar fixes have their own journey (Master this
 * session), so the loop covers the other two habits the coach points out: word choice and fillers.
 */
export type RetryFocus =
  | { kind: 'vocabulary'; before: string; after: string; explanation: string }
  | { kind: 'filler'; word: string };

/** The second attempt: its transcript and analysis. The recording itself is not kept. */
export type Retry = {
  focus: RetryFocus;
  createdAt: number;
  durationSec: number | null;
  transcript: string;
  segments: Segment[];
  wordCount: number;
  analysis: Analysis;
};

/** One correction the learner practices with their own voice. */
export type MasteryItem = {
  quote: string;
  fix: string;
  issue: string;
  explanation: string;
  /** Where the mistake is in the original recording. */
  span: Span | null;
  attempts: number;
  /** Attempts that failed since the last success, for offering hints. */
  misses: number;
  /** Hints shown (1: clue, 2: answer). Hints never count as a success. */
  hints: number;
  verified: boolean;
  verifiedAt?: number;
  /** The learner's own recording of the fix: the latest successful one, or the last try. */
  audio?: string | null;
  audioVerified?: boolean;
  /** The latest attempt, passed or not, so the learner can hear what they just said. */
  lastTry?: string | null;
  lastHeard?: string;
  lastPassed?: boolean;
  /** The sentence in the learner's native language, kept after the first request. */
  tr?: Translated;
  /** A fuller explanation asked for on an older session, kept after the first request. */
  why?: Translated;
};

/** A session the learner works through: each fix, then the whole paragraph read back. */
export type Mastery = {
  id: string;
  sessionId: string;
  target: Target;
  createdAt: number;
  updatedAt: number;
  original: string;
  /** The original paragraph with every fix in place. */
  corrected: string;
  originalAudio: string | null;
  items: MasteryItem[];
  status: 'practicing' | 'mastered';
  /** The best full read back: all fixes said right. Kept until a new one also passes. */
  final?: { audio: string | null; transcript: string; at: number; live: boolean } | null;
  completedAt?: number;
  /** Times the whole paragraph was mastered. */
  rounds?: number;
};

/** Notification choices. Times are local hours and minutes. Quiet hours may cross midnight (22 to 7). */
export type NotifyPrefs = {
  daily?: boolean;
  weekly?: boolean;
  practice?: boolean;
  achievements?: boolean;
  hour?: number;
  minute?: number;
  quietStart?: number;
  quietEnd?: number;
};

export type Reminder = { hour: number; minute: number; days: number[]; ids: string[]; createdAt: number };

export type Profile = {
  name: string;
  goal: ContextKey;
  createdAt: number;
  /** Read corrections aloud. On unless turned off. */
  voice?: boolean;
  /** When the person agreed to send their voice and text to the AI service. */
  aiConsent?: number;
  /** The version of the recording and AI notice `aiConsent` was given to. Missing for people who agreed before versions were stored. */
  aiConsentVersion?: string;
  /** The Terms of Service and Privacy Policy: the version the person accepted, and when. Separate from `aiConsent`. */
  legal?: { version: string; at: number };
  /**
   * Voice recognition: the optional voiceprint agreement, separate from everything else. `waiting` means agreed,
   * but nothing was recorded for it and no voiceprint exists. `withdrawn` keeps the date, so another device
   * cannot bring the agreement back. Missing: never agreed.
   */
  voiceprint?: { consentAt: number; policyVersion: string; status: 'waiting' | 'withdrawn'; withdrawnAt?: number } | null;
  /** When the optional voice recognition page was shown. Nothing else is stored when the person says "Not now". */
  voiceAsked?: number;
  /** When we asked for a star rating after the first session, so we only ask once. */
  ratingAsked?: number;
  /** Live coach: show every coach message translated into this language. */
  translateTo?: 'en' | 'ar' | 'fr' | 'es' | 'de' | 'off';
  /** Live coach: show what was heard so it can be fixed before sending. On unless set to false. */
  reviewSpeech?: boolean;
  /** Read coach messages and corrections a little slower. */
  slowVoice?: boolean;
  /** Live coach the learner picked in the Talk tab, and the level it found for each language. */
  coach?: string;
  levels?: Partial<Record<Target, 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'>>;
  /** Language they practice speaking, and for Arabic, which kind. */
  target?: Target;
  variety?: Variety;
  /** The learner's own first language: explanations, translations and practice sentences use it. Not the app language. */
  native?: 'en' | 'ar' | 'fr' | 'es' | 'de';
  /** The learner's photo, a small square JPEG as a data URL, chosen on Profile. Optional. */
  photo?: string | null;
  /** How fast recordings play back: 0.5, 0.75, 1 or 1.25. Normal when not set. */
  playbackRate?: number;
  /** Which notifications the learner wants, and when. Everything is off until they turn it on. */
  notify?: NotifyPrefs;
  /** Practice reminders the learner chose, with the ids of the scheduled notifications. */
  reminder?: Reminder | null;
  /** The guide on Home was taken or skipped, so it is not offered again by itself. */
  guideSeen?: boolean;
  /** What Santa learned in the onboarding conversation. Missing when it was skipped; nothing is made up then. */
  santa?: {
    at: number; goals: string[]; challenges: string[]; noticed: string[]; focus: string;
    /** A first, indicative level from the chat with Santa (not an exam). `cefr` null: too little speech. */
    level?: { cefr: string | null; confidence: 'low' | 'medium' | 'high'; why: string; words: number; native?: boolean };
    /** Words per minute over the answers given by voice, when there were enough of them. Measured, not guessed. */
    pace?: number;
  } | null;
  /** Conversations the learner described to rehearse with an AI (Practice your meeting, "Create your own scenario"). */
  scenarios?: import('./scenarios').Scenario[];
  /**
   * The learner's voiceprint, made only after they agreed to it on the voice setup screen. It stays on this
   * device (it never travels with account sync) and is removed by "Delete my voiceprint" or "Erase my data".
   */
  voiceId?: VoiceId | null;
  /** When the learner put away the offer on Home to set up voice recognition. */
  voicePromptOff?: number;
  updatedAt?: number;
};

/* ------------------------------------------------------------------ */
/* Learning profile: recurring mistakes and the practice done on them  */
/* ------------------------------------------------------------------ */

/** One time the learner made this mistake, linked to the session (and so to its recording). */
export type SkillExample = {
  sessionId: string;
  at: number;
  quote: string;
  fix: string;
  why: string;
  /** Where it was said in that session's recording, when word times were available. */
  span: Span | null;
  kind: 'grammar' | 'vocabulary' | 'filler';
};

/** One piece of evidence: a practice answer, a repeated correction, or a use in a normal recording. */
export type SkillAttempt = {
  id: string;
  at: number;
  /** voice / text: a Practice answer. repeat: the fix said back in Master this session. recording: used in an ordinary recording. */
  via: 'voice' | 'text' | 'repeat' | 'recording';
  ok: boolean;
  /** The sentence the learner was asked to say (in their native language), for Practice answers. */
  prompt?: string;
  /** What the learner said or typed. */
  answer: string;
  /** The exact words that were still wrong, and the better form. */
  part?: string;
  better?: string;
  note?: string;
  /** The learner's own recording of this attempt, kept on this device. */
  audio?: string | null;
  /** For a card said out loud: the sentence that was on the card, as it was said and as it should be. */
  card?: { quote: string; fix: string };
  /** For recordings: the session it was said in, and where. */
  sessionId?: string;
  span?: Span | null;
};

export type SkillStatus = 'discovered' | 'learning' | 'improving' | 'mastered';

/** A learning target: one habit that keeps coming back, with everything known about it. */
export type Skill = {
  id: string;
  target: Target;
  category: SkillCategory;
  /** The mistaken words and the right ones ("was" and "were"). Either can be empty (a missing or extra word). */
  before: string;
  after: string;
  /** An English name for broad habits ("Past tense"). Empty when before and after say it all. */
  label?: string;
  rule?: string;
  /** Newest first. */
  examples: SkillExample[];
  /** Every time it was heard, and the sessions it was heard in. */
  count: number;
  from: string[];
  firstAt: number;
  lastAt: number;
  /** Newest first. */
  attempts: SkillAttempt[];
  right: number;
  wrong: number;
  /** Correct uses in ordinary recordings. */
  usedRight: number;
  /** Correct in a row, across practice and recordings. A new mistake resets it. */
  streak: number;
  /** Times the mistake came back after it had been said right. */
  relapses: number;
  /** Different sentences answered right, and the days they were answered on. */
  rightPrompts: string[];
  rightDays: string[];
  firstRightAt?: number;
  lastRightAt?: number;
  /** When the learner said "I'm confident". Their own feeling, never proof of mastery. */
  confidentAt?: number | null;
  /** When the learner last added it to their training plan, and last took it out. The later one counts. */
  planAt?: number;
  planOffAt?: number;
  /** The explanation in the learner's native language, kept so it is asked for only once. */
  why?: Translated;
  status: SkillStatus;
  masteredAt?: number;
  /** Spaced review: the step in the schedule and when it is next due. */
  step: number;
  reviewAt: number | null;
  updatedAt: number;
};

export type Learning = { v: 1; skills: Skill[]; seen: string[] };
