// The take that is running right now, wherever it was started. The app shows one bar for it, so the
// microphone is never on without a visible way to stop it, and the learner can walk around the app
// while it keeps listening.
import { useSyncExternalStore } from 'react';

export type ActiveRecording = {
  /** What is being recorded, for the bar: "Reading the paragraph", "Your practice". */
  label: string;
  /** Ends the take the same way its own stop button does. */
  stop: () => void;
  /** When it started, so the bar can count up without being told. */
  startedAt: number;
};

let active: ActiveRecording | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

/** Called when a take starts. Replaces any previous one: only one microphone at a time. */
export function startActiveRecording(a: Omit<ActiveRecording, 'startedAt'>) {
  active = { ...a, startedAt: Date.now() };
  emit();
}

/** Called when a take ends, however it ended. Safe to call when nothing is running. */
export function endActiveRecording() {
  if (!active) return;
  active = null;
  emit();
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
const snapshot = () => active;

/** The take running now, or null. */
export function useActiveRecording() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
