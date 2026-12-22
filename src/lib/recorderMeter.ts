import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated } from 'react-native';
import type { AudioRecorder } from 'expo-audio';

/** Microphone loudness from 0 (silence) to 1, from the recorder's dBFS metering. */
export const levelOf = (metering: number | null | undefined) => (metering != null ? Math.max(0, Math.min(1, (metering + 55) / 55)) : 0);

/** The halo's size for a loudness value: 1 at silence, 1 + k at full voice. */
export const grow = (level: Animated.Value, k: number) => level.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + k] });

/** A loudness value that only the animated halo reads, so a new reading never redraws the screen. */
export function useLevelValue() {
  const [level] = useState(() => new Animated.Value(0));
  return level;
}

export type TakeStatus = {
  /** The recorder itself is recording (false while the phone has paused it). */
  isRecording: boolean;
  /** Whole seconds of this take, as the recorder reports them. */
  seconds: number;
  /** The recorder reports loudness at all. */
  metering: boolean;
  /** Something loud enough to be a voice has been heard during this take. */
  heard: boolean;
  /** The longest this take has been, in whole seconds (kept when the phone ends the recording). */
  longestSec: number;
  /** The recorder has reported some length for this take. */
  taken: boolean;
};

const same = (a: TakeStatus, b: TakeStatus) =>
  a.isRecording === b.isRecording && a.seconds === b.seconds && a.metering === b.metering && a.heard === b.heard && a.longestSec === b.longestSec && a.taken === b.taken;

/**
 * What a recording screen needs from the recorder, without redrawing the whole screen several times a second.
 * The recorder is read every `every` ms while a take is on; the loudness goes straight into an Animated value
 * (only the halo moves), and the screen re-renders only when a whole second passes or the recorder starts,
 * stops or is paused. The exact length is read with durationMs() / longestMs() when it is needed.
 */
export function useRecorderMeter(recorder: AudioRecorder, active: boolean, every = 120) {
  const level = useLevelValue();
  const peak = useRef(0);
  const longest = useRef(0);
  const [status, setStatus] = useState<TakeStatus>({ isRecording: false, seconds: 0, metering: false, heard: false, longestSec: 0, taken: false });

  useEffect(() => {
    const read = () => {
      let st;
      try {
        st = recorder.getStatus();
      } catch {
        return;
      }
      const ms = st.durationMillis || 0;
      const lv = levelOf(st.metering);
      if (active) {
        level.setValue(lv);
        if (lv > peak.current) peak.current = lv;
        if (ms > longest.current) longest.current = ms;
      }
      const next: TakeStatus = {
        isRecording: !!st.isRecording,
        seconds: Math.floor(ms / 1000),
        metering: st.metering != null,
        heard: peak.current >= 0.15,
        longestSec: Math.floor(longest.current / 1000),
        taken: longest.current > 0,
      };
      setStatus((prev) => (same(prev, next) ? prev : next));
    };
    read();
    // Between takes nothing on screen depends on the recorder: read once, then leave it alone, so a screen
    // that stays open (Record is the landing tab) costs nothing while the mic is off.
    if (!active) return;
    const id = setInterval(read, every);
    return () => clearInterval(id);
  }, [recorder, active, every, level]);

  const tools = useMemo(
    () => ({
      /** The take's length right now, in milliseconds. */
      durationMs: () => {
        try {
          return recorder.getStatus().durationMillis || 0;
        } catch {
          return 0;
        }
      },
      /** The longest this take has been, in milliseconds. */
      longestMs: () => longest.current,
      /** Call when a new take starts. */
      reset: () => {
        peak.current = 0;
        longest.current = 0;
        level.setValue(0);
        setStatus((prev) => ({ ...prev, seconds: 0, heard: false, longestSec: 0, taken: false }));
      },
    }),
    [recorder, level],
  );

  return { level, status, ...tools };
}
