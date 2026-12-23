// Teaching Lango the learner's voice: the five sentences they read, and the rules that decide when a
// sentence has been heard. Pure, with no runtime imports, so the rules are unit tested.
//
// The whole enrollment is one recording that is paused between sentences, because PyannoteAI builds a
// voiceprint from a single clip of at most 30 seconds. Only loudness is looked at on the phone; nothing
// here knows what was said.

/** Sentences in the language being learned: short, everyday, and different enough to cover many sounds. */
export const PHRASES: Record<'en' | 'ar' | 'fr' | 'es' | 'de', string[]> = {
  en: [
    'I am teaching Lango the sound of my voice.',
    'Every morning I drink coffee and read the news.',
    'My family and I like to travel in summer.',
    'Today is a good day to learn something new.',
    'I practice speaking a little more every single day.',
  ],
  ar: [
    'أنا أعلّم لانجو صوتي حتى يعرفني دائماً.',
    'كل صباح أشرب القهوة وأقرأ الأخبار.',
    'أحب أن أسافر مع عائلتي في الصيف.',
    'اليوم يوم جميل لأتعلم شيئاً جديداً.',
    'أتدرب على الكلام قليلاً كل يوم.',
  ],
  fr: [
    "J'apprends à Lango le son de ma voix.",
    'Chaque matin, je bois un café et je lis les nouvelles.',
    'Ma famille et moi aimons voyager en été.',
    "Aujourd'hui est un bon jour pour apprendre quelque chose.",
    "Je m'entraîne à parler un peu plus chaque jour.",
  ],
  es: [
    'Le enseño a Lango el sonido de mi voz.',
    'Cada mañana tomo café y leo las noticias.',
    'A mi familia y a mí nos gusta viajar en verano.',
    'Hoy es un buen día para aprender algo nuevo.',
    'Practico hablar un poco más cada día.',
  ],
  de: [
    'Ich bringe Lango den Klang meiner Stimme bei.',
    'Jeden Morgen trinke ich Kaffee und lese die Nachrichten.',
    'Meine Familie und ich reisen gern im Sommer.',
    'Heute ist ein guter Tag, um etwas Neues zu lernen.',
    'Ich übe jeden Tag ein bisschen mehr zu sprechen.',
  ],
};

/** All times are milliseconds of recorded sound (pauses between sentences do not count). */
export const RULES = {
  /** Listening to the room before the first sentence. */
  roomMs: 1200,
  /** A room this loud (0 to 1) gets a "find a quieter place" note. */
  noisy: 0.32,
  /** Voice that must be heard before a sentence can count. */
  minVoicedMs: 1400,
  /** Quiet after the voice that means the sentence is finished. */
  endQuietMs: 900,
  /** No voice at all for this long: the sentence was missed. */
  noVoiceMs: 5000,
  /** One sentence never records longer than this. */
  phraseMaxMs: 7000,
  /** The whole clip stays under PyannoteAI's 30 seconds. */
  budgetMs: 29000,
  /** A clip that ran out of time is still used when it holds this much voice. */
  enoughVoicedMs: 10000,
  /** Voice that fills one sentence's part of the ring. */
  ringVoicedMs: 2600,
};

export type EnrollPhase =
  /** Listening to the room. */
  | 'room'
  /** The room is loud: waiting for the learner to move or to go on anyway. */
  | 'noisy'
  /** Recording one sentence. */
  | 'say'
  /** The sentence was heard: the recorder rests while the next one is shown. */
  | 'heard'
  /** Nothing was heard: waiting for a tap to try the sentence again. */
  | 'missed'
  /** Every sentence is in (or the clip is full and holds enough voice). */
  | 'done'
  /** The clip is full without enough voice: start over. */
  | 'restart';

export type Enroll = {
  phase: EnrollPhase;
  /** Which sentence is on screen. */
  index: number;
  count: number;
  /** The room's own loudness, 0 to 1. */
  ambient: number;
  roomMs: number;
  roomSum: number;
  /** This sentence: voice heard, quiet since the last voice, and sound recorded. */
  voicedMs: number;
  quietMs: number;
  phraseMs: number;
  /** Voice heard in sentences that counted, and sound recorded in all. */
  totalVoicedMs: number;
  totalMs: number;
};

export const startEnroll = (count = 5): Enroll => ({
  phase: 'room', index: 0, count, ambient: 0, roomMs: 0, roomSum: 0, voicedMs: 0, quietMs: 0, phraseMs: 0, totalVoicedMs: 0, totalMs: 0,
});

/** How loud counts as a voice: clearly above the room, and never so low that a hum passes. */
export const voiceLevel = (ambient: number) => Math.min(0.6, Math.max(0.28, ambient + 0.18));

const freshPhrase = (s: Enroll): Enroll => ({ ...s, voicedMs: 0, quietMs: 0, phraseMs: 0 });

/** Out of time: use the clip if it holds enough voice, start over if not. */
const outOfTime = (s: Enroll, voiced: number): Enroll => ({ ...s, totalVoicedMs: voiced, phase: voiced >= RULES.enoughVoicedMs ? 'done' : 'restart' });

/** One loudness reading while the recorder runs: `level` 0 to 1, `dt` the sound recorded since the last reading. */
export function tick(s: Enroll, level: number, dt: number): Enroll {
  if (dt <= 0) return s;
  if (s.phase === 'room') {
    const roomMs = s.roomMs + dt;
    const roomSum = s.roomSum + level * dt;
    const totalMs = s.totalMs + dt;
    if (roomMs < RULES.roomMs) return { ...s, roomMs, roomSum, totalMs };
    const ambient = roomSum / roomMs;
    return { ...s, roomMs, roomSum, totalMs, ambient, phase: ambient >= RULES.noisy ? 'noisy' : 'say' };
  }
  if (s.phase !== 'say') return s;

  const voice = level >= voiceLevel(s.ambient);
  const n: Enroll = {
    ...s,
    voicedMs: s.voicedMs + (voice ? dt : 0),
    quietMs: voice ? 0 : s.quietMs + dt,
    phraseMs: s.phraseMs + dt,
    totalMs: s.totalMs + dt,
  };
  const enough = n.voicedMs >= RULES.minVoicedMs;
  const finished = enough && (n.quietMs >= RULES.endQuietMs || n.phraseMs >= RULES.phraseMaxMs);
  if (finished) {
    const total = n.totalVoicedMs + n.voicedMs;
    return { ...n, totalVoicedMs: total, phase: n.index >= n.count - 1 ? 'done' : 'heard' };
  }
  if (n.totalMs >= RULES.budgetMs) return outOfTime(n, n.totalVoicedMs + n.voicedMs);
  // Nothing that sounds like a voice, or only a cough, in the time a sentence takes.
  if ((n.voicedMs < 300 && n.phraseMs >= RULES.noVoiceMs) || n.phraseMs >= RULES.phraseMaxMs) return { ...n, phase: 'missed' };
  return n;
}

/** There is room in the clip for one more sentence. */
const hasRoom = (s: Enroll) => s.totalMs + RULES.minVoicedMs + RULES.endQuietMs + 1500 <= RULES.budgetMs;

/** After a heard sentence: on to the next one. */
export function nextPhrase(s: Enroll): Enroll {
  if (s.phase !== 'heard') return s;
  const n = freshPhrase({ ...s, index: s.index + 1, phase: 'say' });
  return hasRoom(n) ? n : outOfTime(n, n.totalVoicedMs);
}

/** After a missed sentence (a tap on "Try again"), or after "Continue anyway" in a loud room. */
export function resume(s: Enroll): Enroll {
  if (s.phase !== 'missed' && s.phase !== 'noisy') return s;
  const n = freshPhrase({ ...s, phase: 'say' });
  return hasRoom(n) ? n : outOfTime(n, n.totalVoicedMs);
}

/** How full the ring is, 0 to 1: one part per sentence, filling while the voice is heard. */
export function ringOf(s: Enroll): number {
  if (s.phase === 'done') return 1;
  if (s.phase === 'room' || s.phase === 'noisy' || s.phase === 'restart') return 0;
  const done = s.phase === 'heard' ? s.index + 1 : s.index;
  const part = s.phase === 'say' ? Math.min(0.9, s.voicedMs / RULES.ringVoicedMs) : 0;
  return Math.min(1, (done + part) / s.count);
}
