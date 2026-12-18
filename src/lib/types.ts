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
};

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
};
