// A rehearsal call starts by itself only when the learner has just tapped "Call" on the screen before it.
// That tap is remembered here for a few seconds. Opening the call's address any other way (a reload, a link)
// finds nothing here, and the call then waits for its own "Start the call" button.
let armedAt = 0;

/** Call inside the tap on "Call". */
export function armCall(now = Date.now()) {
  armedAt = now;
}

/** True once, and only shortly after the tap. */
export function takeCall(now = Date.now()): boolean {
  const ok = armedAt > 0 && now - armedAt < 8000;
  armedAt = 0;
  return ok;
}
