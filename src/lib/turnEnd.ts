// Knowing when a person has finished answering, from the loudness of the microphone alone. It is patient on
// purpose: a pause to think is not the end, only a real silence after they have spoken is. When they have only
// said a few words it waits longer. In a room that never goes fully quiet, a much longer stretch that is far
// quieter than their own voice also ends the turn. When the device reports no loudness, the person ends the
// turn with a tap.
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

export type Turn = { began: number; floor: number; voiced: number; quietSince: number | null; voice: number; lowSince: number | null; /** The silence that ends this turn, when the question asked calls for its own. */ quiet?: number };
export type Heard = 'wait' | 'done' | 'nothing';

export const newTurn = (now: number, quiet?: number): Turn => ({ began: now, floor: 0.25, voiced: 0, quietSince: null, voice: 0, lowSince: null, quiet });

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
  if (speaking) {
    turn.voiced++;
    turn.quietSince = null;
    turn.voice += (level - turn.voice) / Math.min(turn.voiced, 20);
  } else if (level < Math.max(0.16, turn.floor + 0.09)) {
    turn.quietSince ??= now;
  } else {
    // Soft sound, perhaps a quiet voice: not silence.
    turn.quietSince = null;
  }
  if (turn.voiced < ENOUGH_VOICE) return now - turn.began >= NOTHING_MS ? 'nothing' : 'wait';
  const quiet = turn.quiet ?? (turn.voiced >= REAL_ANSWER ? END_QUIET_MS : SHORT_QUIET_MS);
  if (turn.quietSince != null && now - turn.quietSince >= quiet) return 'done';
  return turn.lowSince != null && now - turn.lowSince >= NOISY_END_MS ? 'done' : 'wait';
}
