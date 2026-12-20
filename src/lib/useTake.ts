// One short recording: start, stop, and the file it made. Shared by every place where the
// learner records a correction or reads a paragraph back.
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useRecorderMeter } from './recorderMeter';
import { endActiveRecording, startActiveRecording } from './activeRecording';
import { hasNewNative } from './liveSpeech';
import { stopSpeaking } from './voice';
import { stopClip } from './clips';
import { tr } from './i18n';

// Browsers keep the microphone in the background; phones need an app build with the recording service.
const BACKGROUND_OK = Platform.OS === 'web' || hasNewNative();

const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

export type Take = { uri: string; duration: number };

export function useTake(maxSec: number, ensureConsent: () => Promise<boolean>, label?: string) {
  const recorder = useAudioRecorder(PRESET as any);
  const [recording, setRecording] = useState(false);
  // Only the halo follows the loudness (an Animated value); the card redraws once a second while recording.
  const meter = useRecorderMeter(recorder, recording);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const busy = useRef(false);
  const live = useRef(false);
  const resolver = useRef<((t: Take | null) => void) | null>(null);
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
      // Builds with the background recording service keep the microphone on when the screen locks.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, ...(BACKGROUND_OK && Platform.OS !== 'web' ? { allowsBackgroundRecording: true } : null) });
      await recorder.prepareToRecordAsync();
      meter.reset();
      recorder.record();
      setRecording(true);
      startActiveRecording({ label: label || tr('Your recording'), stop: () => { stop(); } });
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
    endActiveRecording();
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
    if (recording && seconds >= maxSec) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  // Leaving the app no longer ends the take: only the stop button, the time limit, or the phone
  // taking the microphone away does. Builds without the background recording service lose the
  // microphone anyway, so there the take ends and what was said up to then is kept.
  const away = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (!live.current) return;
      if (st !== 'active') {
        if (BACKGROUND_OK) away.current = true;
        else stop();
        return;
      }
      if (!away.current) return;
      away.current = false;
      // Back in the app: a call or the system may have taken the microphone while it was away.
      if (!recorder.isRecording) stop();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The component going away ends the take: the microphone never outlives the screen that owns it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (live.current) stop(true); }, []);

  /** A promise for the take that ends next (by the stop button, the time limit or leaving the app). */
  const next = () => new Promise<Take | null>((r) => { resolver.current = r; });

  return { recording, seconds, level, error, setError, denied, start, stop, next };
}
