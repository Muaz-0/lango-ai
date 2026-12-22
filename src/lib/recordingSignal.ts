// One shared answer to "is the Record screen recording right now?", so the Record button in the bottom bar
// can show it without the screen and the bar knowing each other. It changes twice per recording (start and
// stop), never while recording, and holds no audio and no text.
import { useSyncExternalStore } from 'react';

let on = false;
const listeners = new Set<() => void>();

/** Called by the Record screen when its recording starts and when it ends. */
export function setRecordingNow(v: boolean) {
  if (v === on) return;
  on = v;
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export const useRecordingNow = () => useSyncExternalStore(subscribe, () => on, () => false);
