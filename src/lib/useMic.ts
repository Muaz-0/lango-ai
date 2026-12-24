// Start and stop the microphone the same way on every recording screen (Record, Talk, the fix drill
// and every short take). The button must answer the tap at once: the phase changes synchronously,
// before any await, so a tap never looks ignored while the recorder starts or saves.
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type AudioRecorder } from 'expo-audio';
import { useRecorderMeter } from './recorderMeter';
import { stopSpeaking } from './voice';
import { stopClip } from './clips';
import { nextPhase, type MicPhase } from './micPhase';
import { useMicHold } from './liveCoach';

export type { MicPhase };
export type StartResult = 'recording' | 'busy' | 'no-consent' | 'denied' | 'failed' | 'cancelled';
const STOP_TIMEOUT_MS = 4000;

export type MicTake = { uri: string | null; duration: number };

/** Microphone permission without opening the mic twice: read it first, ask only when it is not granted yet. */
async function micAllowed(): Promise<boolean> {
  if (Platform.OS === 'web') {
    // expo-audio's web "get" opens the mic to find out, and the recorder then opens it again.
    // The Permissions API answers without opening it; when it cannot, the recorder's own request asks.
    try {
      const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
      const st = nav?.permissions?.query ? await nav.permissions.query({ name: 'microphone' }) : null;
      return st?.state !== 'denied';
    } catch {
      return true;
    }
  }
  const now = await getRecordingPermissionsAsync();
  if (now.granted) return true;
  if (!now.canAskAgain) return false;
  return (await requestRecordingPermissionsAsync()).granted;
}

export function useMic(preset: object, opts: { background?: boolean; /** A call's own recorder, the same one for as long as the screen is open. */ recorder?: AudioRecorder } = {}) {
  const usual = useAudioRecorder(preset as any);
  const recorder = opts.recorder ?? usual;
  const [phase, setPhaseState] = useState<MicPhase>('idle');
  // The phase as the tap handlers see it, updated in the same tick as the screen's state.
  const now = useRef<MicPhase>('idle');
  const setPhase = (p: MicPhase) => {
    now.current = p;
    setPhaseState(p);
  };
  const recording = phase === 'recording';
  useMicHold(phase !== 'idle'); // the Live Coach stands aside while this records
  // Only the halo follows the loudness; the screen redraws about once a second while recording.
  const meter = useRecorderMeter(recorder, recording);
  const mounted = useRef(true);
  // Set by cancel(): the screen was left while the mic was still starting.
  const cancelled = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // On the web the recorder is not released with the screen: stop it, or the mic stays on out of sight.
      // (On phones expo-audio releases it itself, and it must not be touched after that.)
      if (Platform.OS === 'web' && now.current !== 'idle') {
        try { recorder.stop().catch(() => {}); } catch {}
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Tap on the mic while idle. Shows "starting" at once, then records. */
  async function start(ensureConsent?: () => Promise<boolean>): Promise<StartResult> {
    const p = nextPhase(now.current, 'start');
    if (p !== 'starting') return 'busy';
    setPhase('starting');
    cancelled.current = false;
    stopSpeaking();
    stopClip();
    meter.reset();
    try {
      if (ensureConsent && !(await ensureConsent())) {
        setPhase('idle');
        return 'no-consent';
      }
      if (!(await micAllowed())) {
        setPhase('idle');
        return 'denied';
      }
      // Builds with the background recording service keep the mic on when the screen locks.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, ...(opts.background && Platform.OS !== 'web' ? { allowsBackgroundRecording: true } : null) });
      await recorder.prepareToRecordAsync();
      recorder.record();
      if (!mounted.current || cancelled.current) {
        // The screen closed or was left while the mic was starting: never leave it listening out of sight.
        recorder.stop().catch(() => {});
        if (mounted.current) setPhase('idle');
        return 'cancelled';
      }
      setPhase('recording');
      return 'recording';
    } catch {
      setPhase('idle');
      return 'failed';
    }
  }

  /**
   * Tap on the mic while recording. The button shows "saving" in the same frame, then the file is
   * finished. Resolves with the file and its length, or null when nothing was recording.
   */
  async function stop(): Promise<MicTake | null> {
    if (nextPhase(now.current, 'stop') !== 'stopping') return null;
    const duration = Math.max(meter.durationMs(), meter.longestMs()) / 1000;
    setPhase('stopping');
    let timedOut = false;
    try {
      // A web recorder whose mic was taken away (a call, a headset dropping) may never answer stop().
      // After 4 seconds the take is given up rather than leaving the button on "Saving…" for good.
      await Promise.race([
        recorder.stop(),
        new Promise<void>((done) => setTimeout(() => { timedOut = true; done(); }, STOP_TIMEOUT_MS)),
      ]);
    } catch {
      // A recorder that throws on stop must never leave the button stuck: the finally below resets it.
    } finally {
      setPhase('idle');
      // Not awaited: the next screen state must not wait for the audio session.
      if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
    return { uri: timedOut ? null : recorder.uri ?? null, duration };
  }

  /** Leaving the screen: a start still in progress ends without recording (a running take is stopped by the caller). */
  function cancel() {
    if (now.current === 'starting') cancelled.current = true;
  }

  return { cancel, recorder, meter, phase, recording, starting: phase === 'starting', stopping: phase === 'stopping', live: () => now.current === 'recording', start, stop };
}
