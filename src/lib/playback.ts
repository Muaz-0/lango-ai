// One player for the learner's own recordings: a clip of the original session, a practice attempt or a
// whole reading. Only one plays at a time. The platform part (playback.native / playback.web) does the sound.
import { useEffect, useState } from 'react';
import { engine } from './playbackEngine';
import { stopSpeaking } from './voice';

export type PlayState = { id: string | null; playing: boolean; loading: boolean; pos: number; start: number; end: number; error: string | null };
let state: PlayState = { id: null, playing: false, loading: false, pos: 0, start: 0, end: 0, error: null };
const subs = new Set<(s: PlayState) => void>();
const set = (p: Partial<PlayState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f(state));
};

export function usePlayback(): PlayState {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    return () => {
      subs.delete(setS);
    };
  }, []);
  return s;
}

/**
 * Plays `uri` from `start` to `end` seconds (to the end when not given). Tapping the same id again pauses,
 * and once more resumes where it stopped.
 */
export async function playClip(id: string, uri: string | null, start = 0, end?: number | null) {
  if (state.id === id && state.playing) return pauseClip();
  if (!uri) return set({ id, playing: false, loading: false, error: 'missing' });
  const resume = state.id === id && state.pos > start + 0.05 && state.pos < (state.end || Infinity) - 0.1;
  engine.stop();
  stopSpeaking();
  set({ id, playing: false, loading: true, error: null, start, end: end ?? 0, pos: resume ? state.pos : start });
  try {
    const total = await engine.play(uri, resume ? state.pos : start, end ?? null, (pos) => {
      if (state.id === id) set({ pos });
    }, () => {
      if (state.id === id) set({ playing: false, pos: state.end || state.pos });
    });
    if (state.id !== id) return;
    set({ loading: false, playing: true, end: end ?? total });
  } catch (e) {
    console.warn('playback failed', e);
    if (state.id === id) set({ loading: false, playing: false, error: 'failed' });
  }
}

export function pauseClip() {
  engine.stop();
  set({ playing: false });
}

/** Stops whatever plays, for example before the mic turns on. */
export function stopClip() {
  engine.stop();
  set({ id: null, playing: false, loading: false, pos: 0 });
}

/** Moves the play head of the current clip (used by the progress bar). */
export function seekClip(id: string, uri: string | null, to: number) {
  const wasPlaying = state.id === id && state.playing;
  engine.stop();
  set({ id, pos: to, playing: false });
  if (wasPlaying) playClip(id, uri, state.start, state.end);
}
