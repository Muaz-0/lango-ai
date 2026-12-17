import type { ContextKey } from './theme';
import type { Target, Variety } from './target';

export type Segment = { start: number; end: number; text: string; confidence?: number | null };

export type FillerCount = { word: string; count: number };
export type GrammarItem = { quote: string; issue: string; fix: string; explanation: string; time: number | null };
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
};

export type Session = {
  id: string;
  createdAt: number;
  context: ContextKey;
  source: 'voice' | 'text' | 'sample';
  durationSec: number | null;
  transcript: string;
  segments: Segment[];
  wordCount: number;
  analysis: Analysis;
  /** Language practiced. Older sessions have none and are English. */
  target?: Target;
  variety?: Variety;
  /** Learning Loop: a second recording that targets one fix. Kept inside this session, never a new one. */
  retry?: Retry;
};

/** The one correction a second attempt practices. Saved with the attempt so later wording changes do not move it. */
export type RetryFocus =
  | { kind: 'grammar' | 'vocabulary'; before: string; after: string; issue: string; explanation: string }
  | { kind: 'filler'; word: string };

export type Retry = {
  focus: RetryFocus;
  createdAt: number;
  durationSec: number | null;
  transcript: string;
  segments: Segment[];
  wordCount: number;
  /** The coach's notes on the second attempt, from the same analysis as any session. */
  analysis: Analysis;
};

export type Profile = {
  name: string;
  goal: ContextKey;
  createdAt: number;
  /** Read corrections aloud. On unless turned off. */
  voice?: boolean;
  /** When the person agreed to send their voice and text to the AI service. */
  aiConsent?: number;
  /** Language they practice speaking, and for Arabic, which kind. */
  target?: Target;
  variety?: Variety;
};
