// Knowing when a person has finished answering, from the loudness of the microphone alone. It is patient on
// purpose: a pause to think is not the end, only a long silence after they have really spoken is. When the
// device reports no loudness, or a room never goes quiet, the person ends the turn with a tap.
// No runtime imports, so the unit tests run it directly.

/** Silence this long, after speech, ends the turn. */
export const END_QUIET_MS = 2600;
/** Nothing that sounds like speech for this long: the microphone is turned off again. */
export const NOTHING_MS = 15000;
/** How long the voice must have been heard, in readings, before silence can end the turn. */
const ENOUGH_VOICE = 3;

export type Turn = { began: number; floor: number; voiced: number; quietSince: number | null };
export type Heard = 'wait' | 'done' | 'nothing';

export const newTurn = (now: number): Turn => ({ began: now, floor: 0.25, voiced: 0, quietSince: null });

/** Whether enough of a voice has been heard for this to be an answer. */
export const spoke = (turn: Turn) => turn.voiced >= ENOUGH_VOICE;

/** One loudness reading (0 to 1). Call about five times a second. Changes `turn`. */
export function hear(turn: Turn, level: number, now: number): Heard {
  // The room's own noise: the quietest heard, rising very slowly, so a quiet voice is not learned as noise.
  turn.floor = Math.min(level, turn.floor + 0.0015);
  if (level > Math.max(0.22, turn.floor + 0.15)) {
    turn.voiced++;
    turn.quietSince = null;
  } else if (level < Math.max(0.16, turn.floor + 0.09)) {
    turn.quietSince ??= now;
  } else {
    // Soft sound, perhaps a quiet voice: not silence.
    turn.quietSince = null;
  }
  if (turn.voiced >= ENOUGH_VOICE) return turn.quietSince != null && now - turn.quietSince >= END_QUIET_MS ? 'done' : 'wait';
  return now - turn.began >= NOTHING_MS ? 'nothing' : 'wait';
}
