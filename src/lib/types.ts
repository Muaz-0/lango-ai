import type { ContextKey } from './theme';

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
};

export type Profile = {
  name: string;
  goal: ContextKey;
  createdAt: number;
  /** Read corrections aloud. On unless turned off. */
  voice?: boolean;
  /** When the person agreed to send their voice and text to the AI service. */
  aiConsent?: number;
};
