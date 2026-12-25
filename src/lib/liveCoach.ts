// The Live Coach, as the rest of the app sees it: is it on, is the microphone open right now, and how many
// conversations it has turned into sessions since it was turned on. It holds no audio and no text.
// It is never on when the app starts: only a tap turns it on (useLiveSwitch), and the engine that listens
// lives in LiveCoachAgent.
import { useEffect, useSyncExternalStore } from 'react';

/** mic: the microphone could not be opened. lost: something that was heard could not be sent or coached. load: its code could not be fetched. */
export type LiveNote = '' | 'mic' | 'lost' | 'load';
/** used: it was turned on at least once since the app opened (the engine is loaded from then on). */
/** busy: another part of the app is using the microphone right now (a practice take, a talk, Santa). */
export type LiveState = { on: boolean; listening: boolean; saved: number; note: LiveNote; used: boolean; busy: boolean };

let state: LiveState = { on: false, listening: false, saved: 0, note: '', used: false, busy: false };
const listeners = new Set<() => void>();

export const getLive = () => state;

export function setLive(patch: Partial<LiveState>) {
  const next = { ...state, ...patch };
  if (next.on) next.used = true;
  if (next.busy === state.busy && next.used === state.used && next.on === state.on && next.listening === state.listening && next.saved === state.saved && next.note === state.note) return;
  state = next;
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** For code outside React (the small window over a meeting): told on every change, until the returned function is called. */
export const onLive = subscribe;

export const useLiveCoach = () => useSyncExternalStore(subscribe, getLive, getLive);

let holds = 0;
/**
 * For every screen that opens the microphone itself: while `active` is true the Live Coach stands aside, so
 * two recorders never share the microphone. Tied to the component, so a hold can never be left behind.
 */
export function useMicHold(active: boolean) {
  useEffect(() => {
    if (!active) return;
    holds += 1;
    setLive({ busy: true });
    return () => { holds -= 1; if (holds <= 0) { holds = 0; setLive({ busy: false }); } };
  }, [active]);
}
