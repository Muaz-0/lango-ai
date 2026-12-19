import type { ContextKey } from './theme';
import type { Target, Variety } from './target';

export type Segment = { start: number; end: number; text: string; confidence?: number | null };
/** One word with the time it was said, when the speech-to-text gives word times. */
export type TimedWord = { word: string; start: number; end: number };

export type FillerCount = { word: string; count: number };
export type GrammarItem = { quote: string; issue: string; fix: string; explanation: string; time: number | null };
export type VocabItem = { quote: string; better: string; explanation: string; time: number | null };
export type PronItem = { word: string; tip: string; time: number | null };
export type AlternativeKind = 'stronger' | 'shorter' | 'local' | 'formal';
export type Alternative = { kind: AlternativeKind; text: string; why: string };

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
  /** Other ways to say the main message, each labelled. Sessions from before this was added have none. */
  alternatives?: Alternative[];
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
  /** Set when this session was a Next Challenge, so the next one can build on how it went. */
  challenge?: ChallengeTag;
  /** Learning Loop: a second recording that targets one fix. Kept inside this session, never a new one. */
  retry?: Retry;
  /** The recording itself, kept on this device only. Sessions from before recordings were kept have none. */
  audio?: SavedAudio;
  /** Paragraph Mastery: practice of every correction, then the whole paragraph again. */
  mastery?: Mastery;
};

/** A recording kept on this device. `ref` is a file on phones and an IndexedDB key on the web. */
export type SavedAudio = { ref: string; mime: string; duration: number | null };

/** One correction from the session's analysis, saved when Paragraph Mastery starts so later changes do not move it. */
export type MasteryItem = {
  id: string;
  /** The words as the learner said them, and the coach's correction. */
  quote: string;
  fix: string;
  issue: string;
  explanation: string;
  /** The sentence of the transcript that holds the mistake, exactly as transcribed. */
  sentence: string;
  /** Where the sentence is in the original recording. `precise` is false when only a speech-to-text segment time is known. Null when it could not be found. */
  clip: { start: number; end: number; precise: boolean } | null;
  /** The last practice attempt that used the correction. */
  practice?: { audio: SavedAudio | null; text: string; at: number };
  /** Practice attempts so far, and unsuccessful ones since the last success (for hints). */
  tries: number;
  misses: number;
  /** Times the whole-paragraph reading did not confirm this correction. */
  paragraphMisses?: number;
};

export type MasteryAttempt = {
  at: number;
  /** What the speech-to-text heard in the whole reading. `stitched` when it was joined from the live pieces. */
  text: string;
  segments: Segment[];
  stitched?: boolean;
  duration: number | null;
  audio: SavedAudio | null;
  /** Corrections confirmed from the recording, and ones heard but not clearly enough to count. */
  verified: string[];
  unsure: string[];
};

export type Mastery = {
  v: 1;
  startedAt: number;
  updatedAt: number;
  items: MasteryItem[];
  attempts: MasteryAttempt[];
  /** Set the first time every correction is confirmed in one reading. */
  masteredAt?: number;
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

/** What a learner works on. `levelup` is a harder general challenge for when nothing stands out. */
export type Skill = 'fillers' | 'vocabulary' | 'grammar' | 'sentences' | 'fluency' | 'levelup';
/** targeted: practice the weak spot; apply: same skill, new situation; stretch: a harder situation. */
export type Stage = 'targeted' | 'apply' | 'stretch';

export type ChallengeTag = {
  skill: Skill;
  stage: Stage;
  /** Two different exercises exist for targeted practice, so a second try is never the same prompt. */
  variant: 'a' | 'b';
  /** The session the challenge was planned from: the "before" it is judged against. */
  from: string;
  /** The speaking topic given, so the next challenge picks a new one. */
  prompt: string;
};

/** A practice reminder on this phone. Only saved once the phone confirms it is scheduled. */
export type Reminder = { id: string; at: number; skill: Skill };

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
  /** The next practice reminder they agreed to. */
  reminder?: Reminder;
  /** The session whose reminder offer they skipped, so it is not offered again for it. */
  reminderSkipped?: string;
};
