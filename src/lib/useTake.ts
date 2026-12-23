// One short recording: start, stop, and the file it made. Shared by every place where the
// learner records a correction or reads a paragraph back.
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useRecorderMeter } from './recorderMeter';
import { stopSpeaking } from './voice';
import { stopClip } from './clips';
import { tr } from './i18n';
import { LONG_BPS } from './recordingLimit';
import { useMicHold } from '@/lib/liveCoach';

const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

// A take with no fixed length (the second attempt in Practice this fix): the same sound as the Record screen.
const LONG_PRESET = { ...PRESET, web: { mimeType: 'audio/webm', bitsPerSecond: LONG_BPS } };

export type Take = { uri: string; duration: number };

export function useTake(maxSec: number, ensureConsent: () => Promise<boolean>, long = false) {
  const recorder = useAudioRecorder((long ? LONG_PRESET : PRESET) as any);
  const [recording, setRecording] = useState(false);
  useMicHold(recording); // the Live Coach stands aside while this records
  // Only the halo follows the loudness (an Animated value); the card redraws once a second while recording.
  const meter = useRecorderMeter(recorder, recording);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const busy = useRef(false);
  const live = useRef(false);
  const resolver = useRef<((t: Take | null) => void) | null>(null);
  // Leaving the screen ends the take and frees the microphone: nothing may keep recording out of sight.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (!live.current) return;
      live.current = false;
      try { recorder.stop().catch(() => {}); } catch {} // the apps release the recorder themselves first
      resolver.current?.(null);
      resolver.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { live.current = recording; }, [recording]);
  const seconds = meter.status.seconds;
  const level = meter.level;

  async function start(): Promise<boolean> {
    if (busy.current || live.current) return false;
    busy.current = true;
    setError('');
    stopSpeaking();
    stopClip();
    try {
      if (!(await ensureConsent())) return false;
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setDenied(true);
        setError(tr('Lango needs microphone access to hear you practice.'));
        return false;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (gone.current) return false; // left while the microphone was being opened
      meter.reset();
      recorder.record();
      live.current = true;
      setRecording(true);
      return true;
    } catch {
      setError(tr(Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.'));
      return false;
    } finally {
      busy.current = false;
    }
  }

  /** Ends the take. Resolves with the file, or null when cancelled or too short. */
  async function stop(cancel = false): Promise<Take | null> {
    if (busy.current || !live.current) return null;
    busy.current = true;
    const duration = Math.max(meter.durationMs(), meter.longestMs()) / 1000;
    try {
      await recorder.stop();
    } catch {}
    setRecording(false);
    live.current = false;
    if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    busy.current = false;
    const uri = recorder.uri;
    const take = !cancel && uri && duration >= 0.6 ? { uri, duration } : null;
    if (!cancel && uri && duration < 0.6) setError(tr('That was very short. Hold on a moment longer next time.'));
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
      if (st !== 'active' && live.current) stop();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A promise for the take that ends next (by the stop button, the time limit or leaving the app). */
  const next = () => new Promise<Take | null>((r) => { resolver.current = r; });

  return { recording, seconds, level, error, setError, denied, start, stop, next };
}
