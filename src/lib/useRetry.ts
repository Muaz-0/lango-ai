// Records, transcribes and analyzes a Learning Loop second attempt, then saves it inside the original
// session. It uses the same recorder settings, speech-to-text and analysis as Practice, and never adds
// a new session to the history.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { FriendlyError, transcribe } from './api';
import { countWords } from './analysis';
import { buildSession } from './pipeline';
import { ensureAiConsent } from './consent';
import { stopSpeaking } from './voice';
import { useStore } from './store';
import { tap } from '@/components/ui';
import { tr } from './i18n';
import { asTarget } from './target';
import type { Retry, RetryFocus, Session } from './types';
import type { Step } from '@/components/Analyzing';

/** A second attempt is short and focused on one fix. */
export const RETRY_MIN_SEC = 3;
export const RETRY_MAX_SEC = 60;

// The same recording settings as the Practice screen.
const PRESET = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

export type RetryProblem = { message: string; uri?: string; duration?: number; permission?: boolean };

export function useRetry(session: Session | undefined, focus: RetryFocus | null, onSaved: () => void) {
  const { profile, saveProfile, updateSession } = useStore();
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState<RetryProblem | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const busy = useRef(false);
  const recordingRef = useRef(false);
  useEffect(() => { recordingRef.current = recording; }, [recording]);

  const recorder = useAudioRecorder(PRESET as any);
  const rs = useAudioRecorderState(recorder, 120);
  const seconds = Math.floor((rs.durationMillis || 0) / 1000);
  const level = rs.metering != null ? Math.max(0, Math.min(1, (rs.metering + 55) / 55)) : 0;

  const target = asTarget(session?.target);

  const start = useCallback(async () => {
    if (busy.current || !session || !focus) return;
    busy.current = true;
    setProblem(null);
    try {
      if (!(await ensureAiConsent(profile, saveProfile))) return;
      stopSpeaking();
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setProblem({ message: 'Lango needs microphone access to hear you practice.', permission: true });
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      tap('medium');
    } catch {
      setProblem({ message: Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.' });
    } finally {
      busy.current = false;
    }
  }, [session, focus, profile, saveProfile, recorder]);

  const process = useCallback(
    async (uri: string, duration: number) => {
      if (!session || !focus) return;
      setProblem(null);
      setStep('upload');
      const timer = setTimeout(() => setStep('transcribe'), 900);
      try {
        const res = await transcribe(uri, target);
        clearTimeout(timer);
        if (countWords(res.text) < 3) {
          setStep(null);
          return setProblem({ message: 'We could not hear enough speech. Try again a little closer to the mic.' });
        }
        setStep('analyze');
        // The normal analysis. Only its results are kept: the session it builds is never saved.
        const built = await buildSession({
          transcript: res.text,
          segments: res.segments,
          context: session.context,
          source: 'voice',
          durationSec: res.duration ?? duration,
          target,
          variety: session.variety,
        });
        const retry: Retry = {
          focus,
          createdAt: Date.now(),
          durationSec: built.durationSec,
          transcript: built.transcript,
          segments: built.segments,
          wordCount: built.wordCount,
          analysis: built.analysis,
        };
        await updateSession(session.id, { retry });
        setStep(null);
        tap('success');
        onSaved();
      } catch (e) {
        clearTimeout(timer);
        setStep(null);
        setProblem({ message: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', uri, duration });
      }
    },
    [session, focus, target, updateSession, onSaved],
  );

  const stop = useCallback(
    async (cancel = false) => {
      if (busy.current) return;
      busy.current = true;
      const duration = (rs.durationMillis || 0) / 1000;
      try {
        await recorder.stop();
      } catch {}
      setRecording(false);
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      busy.current = false;
      if (cancel) return;
      tap('medium');
      const uri = recorder.uri;
      if (!uri) return setProblem({ message: 'The recording did not save. Please try again.' });
      if (duration < RETRY_MIN_SEC) return setProblem({ message: tr('Talk for at least {n} seconds so there is something to coach.', { n: RETRY_MIN_SEC }) });
      process(uri, duration);
    },
    [rs.durationMillis, recorder, process],
  );

  const stopRef = useRef(stop);
  useEffect(() => { stopRef.current = stop; }, [stop]);

  // Stop on its own at the time limit.
  useEffect(() => {
    if (recording && seconds >= RETRY_MAX_SEC) stopRef.current();
  }, [seconds, recording]);

  // Phones stop the mic when the app leaves the screen, so end the take cleanly instead of hanging.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && recordingRef.current) {
        stopRef.current(true);
        setProblem({ message: 'Recording stopped because you left the app. Tap the mic to try again.' });
      }
    });
    return () => sub.remove();
  }, []);

  // Leaving the screen while recording throws the take away.
  useEffect(() => () => {
    if (recordingRef.current) {
      recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  }, [recorder]);

  const retryUpload = useCallback(() => {
    if (problem?.uri) process(problem.uri, problem.duration || 0);
  }, [problem, process]);

  return { recording, seconds, level, step, problem, start, stop, retryUpload, target };
}
