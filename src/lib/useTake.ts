// One short recording: start, stop, and the file it made. Shared by every place where the
// learner records a correction or reads a paragraph back.
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { RecordingPresets } from 'expo-audio';
import { useMic } from './useMic';
import { tr } from './i18n';
import { LONG_BPS } from './recordingLimit';

const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

// A take with no fixed length (the second attempt in Practice this fix): the same sound as the Record screen.
const LONG_PRESET = { ...PRESET, web: { mimeType: 'audio/webm', bitsPerSecond: LONG_BPS } };

export type Take = { uri: string; duration: number };

export function useTake(maxSec: number, ensureConsent: () => Promise<boolean>, long = false) {
  const mic = useMic(long ? LONG_PRESET : PRESET);
  const { recording, meter } = mic;
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const resolver = useRef<((t: Take | null) => void) | null>(null);
  // Left the screen: the recorder is stopped by useMic, and nothing waits for the take any more.
  useEffect(() => () => { resolver.current = null; }, []);
  const seconds = meter.status.seconds;
  const level = meter.level;

  async function start(): Promise<boolean> {
    setError('');
    const r = await mic.start(ensureConsent);
    if (r === 'denied') {
      setDenied(true);
      setError(tr('Lango needs microphone access to hear you practice.'));
    } else if (r === 'failed') {
      setError(tr(Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.'));
    }
    return r === 'recording';
  }

  /** Ends the take. Resolves with the file, or null when cancelled or too short. */
  async function stop(cancel = false): Promise<Take | null> {
    const done = await mic.stop();
    if (!done) return null;
    const { uri, duration } = done;
    const take = !cancel && uri && duration >= 0.6 ? { uri, duration } : null;
    if (!cancel && !uri) setError(tr('The recording did not save. Please try again.'));
    else if (!cancel && duration < 0.6) setError(tr('That was very short. Hold on a moment longer next time.'));
    resolver.current?.(take);
    resolver.current = null;
    return take;
  }

  // Stops at the time limit and keeps what was said.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (recording && seconds >= maxSec) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  // Leaving the app ends a short take but keeps what was recorded so far.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && mic.live()) stop();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A promise for the take that ends next (by the stop button, the time limit or leaving the app). */
  const next = () => new Promise<Take | null>((r) => { resolver.current = r; });

  return { recording, starting: mic.starting, stopping: mic.stopping, seconds, level, error, setError, denied, start, stop, next };
}
