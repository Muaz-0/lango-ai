// Knowing when a person has finished answering, from the loudness of the microphone alone. It is patient on
// purpose: a pause to think is not the end, only a real silence after they have spoken is. When they have only
// said a few words it waits longer. In a room that never goes fully quiet, a much longer stretch that is far
// quieter than their own voice also ends the turn. A steady sound well below their voice is the room (a fan, a
// laptop raising its microphone's gain), even when it is loud enough to pass for speech: it ends the turn like
// silence does. When the device reports no loudness, the person ends the turn with a tap.
// No runtime imports, so the unit tests run it directly.

/** Silence this long, after a real answer, ends the turn. */
export const END_QUIET_MS = 2000;
/** The same after only a few words: they may still be thinking. */
export const SHORT_QUIET_MS = 2600;
/** Far quieter than their own voice for this long ends the turn, even if the room is not silent. */
export const NOISY_END_MS = 4500;
/** Nothing that sounds like speech for this long: the microphone is turned off again. */
export const NOTHING_MS = 15000;
/** How long the voice must have been heard, in readings, before silence can end the turn. */
const ENOUGH_VOICE = 3;
/** Voice readings (about 3 seconds of speech) from which the shorter silence is enough. */
const REAL_ANSWER = 15;
/** Room noise: at most this loud, this far below their voice, and this steady (speech moves much more). */
const HUSH_LOUDEST = 0.44;
const HUSH_OF_VOICE = 0.7;
const HUSH_SPREAD = 0.08;

/** A stretch of readings that sound like the room and not like them. */
type Hush = { since: number; min: number; max: number; /** Some of it was loud enough to have passed for speech. */ passed: boolean };
export type Turn = { began: number; floor: number; voiced: number; quietSince: number | null; voice: number; lowSince: number | null; hush: Hush | null; /** The silence that ends this turn, when the question asked calls for its own. */ quiet?: number; /** Added to `quiet` after only a few words. */ shortExtra: number };
export type Heard = 'wait' | 'done' | 'nothing';

export const newTurn = (now: number, quiet?: number, shortExtra = 0): Turn => ({ began: now, floor: 0.25, voiced: 0, quietSince: null, voice: 0, lowSince: null, hush: null, quiet, shortExtra });

/** Whether enough of a voice has been heard for this to be an answer. */
export const spoke = (turn: Turn) => turn.voiced >= ENOUGH_VOICE;

/** One loudness reading (0 to 1). Call about five times a second. Changes `turn`. */
export function hear(turn: Turn, level: number, now: number): Heard {
  // The room's own noise: the quietest heard, rising very slowly, so a quiet voice is not learned as noise.
  turn.floor = Math.min(level, turn.floor + 0.0015);
  const speaking = level > Math.max(0.22, turn.floor + 0.15);
  // Not loud enough to be speech, and far below how loud they have been speaking. A reading that still
  // sounds like speech never counts, however loud they were before (a laugh, the phone moved away).
  const low = turn.voiced >= ENOUGH_VOICE && !speaking && level < turn.voice * 0.6;
  if (low) turn.lowSince ??= now;
  else turn.lowSince = null;
  const underVoice = turn.voiced >= ENOUGH_VOICE && level < Math.min(HUSH_LOUDEST, turn.voice * HUSH_OF_VOICE);
  const h = turn.hush;
  if (!underVoice) turn.hush = null;
  else if (h && Math.max(h.max, level) - Math.min(h.min, level) < HUSH_SPREAD) turn.hush = { since: h.since, min: Math.min(h.min, level), max: Math.max(h.max, level), passed: h.passed || speaking };
  else turn.hush = { since: now, min: level, max: level, passed: speaking };
  if (speaking) {
    turn.voiced++;
    turn.quietSince = null;
    // What may be the room never teaches the voice, or the voice would sink to meet the noise.
    if (!underVoice) turn.voice += (level - turn.voice) / Math.min(turn.voiced, 20);
  } else if (level < Math.max(0.16, turn.floor + 0.09)) {
    turn.quietSince ??= now;
  } else {
    // Soft sound, perhaps a quiet voice: not silence.
    turn.quietSince = null;
  }
  if (turn.voiced < ENOUGH_VOICE) return now - turn.began >= NOTHING_MS ? 'nothing' : 'wait';
  const real = turn.voiced >= REAL_ANSWER;
  const quiet = turn.quiet != null ? turn.quiet + (real ? 0 : turn.shortExtra) : real ? END_QUIET_MS : SHORT_QUIET_MS;
  if (turn.quietSince != null && now - turn.quietSince >= quiet) return 'done';
  if (turn.hush?.passed && now - turn.hush.since >= quiet) return 'done';
  return turn.lowSince != null && now - turn.lowSince >= NOISY_END_MS ? 'done' : 'wait';
}
