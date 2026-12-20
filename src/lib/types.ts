import type { ContextKey } from './theme';
import type { Target, Variety } from './target';
import type { Word } from './words';

export type { Word };
/** Where something was said in the recording, in seconds. */
export type Span = { start: number; end: number };

export type Segment = { start: number; end: number; text: string; confidence?: number | null };

export type FillerCount = { word: string; count: number };
export type GrammarItem = { quote: string; issue: string; fix: string; explanation: string; time: number | null; span?: Span | null };
export type VocabItem = { quote: string; better: string; explanation: string; time: number | null };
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

export type Reminder = { hour: number; minute: number; days: number[]; ids: string[]; createdAt: number };

export type Profile = {
  name: string;
  goal: ContextKey;
  createdAt: number;
  /** Read corrections aloud. On unless turned off. */
  voice?: boolean;
  /** When the person agreed to send their voice and text to the AI service. */
  aiConsent?: number;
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
  /** Practice reminders the learner chose, with the ids of the scheduled notifications. */
  reminder?: Reminder | null;
  updatedAt?: number;
};
