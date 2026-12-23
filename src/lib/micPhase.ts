// The microphone button's phases, as a pure function so the rules are unit tested.
// idle -> starting -> recording -> stopping -> idle. A tap in "starting" or "stopping" is not lost:
// the button already shows a spinner for it, and the tap itself does nothing.
// No runtime imports, so the unit tests can run it directly.

export type MicPhase = 'idle' | 'starting' | 'recording' | 'stopping';

export function nextPhase(phase: MicPhase, action: 'start' | 'stop'): MicPhase {
  if (action === 'start') return phase === 'idle' ? 'starting' : phase;
  return phase === 'recording' ? 'stopping' : phase;
}
