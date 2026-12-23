// Records, transcribes and analyzes a Learning Loop second attempt, then saves it inside the original
// session. It uses the shared take recorder, the same speech-to-text and the same analysis as Practice,
// and never adds a new session to the history. The recording itself is not kept.
import { useCallback, useState } from 'react';
import { FriendlyError, transcribe } from './api';
import { countWords } from './analysis';
import { buildSession } from './pipeline';
import { ensureAiConsent } from './consent';
import { useStore } from './store';
import { useTake, type Take } from './useTake';
import { LONG_MAX_SEC } from './recordingLimit';
import { tap } from '@/components/ui';
import { tr } from './i18n';
import { asTarget } from './target';
import type { Retry, RetryFocus, Session } from './types';
import type { Step } from '@/components/Analyzing';

/** The same limits as a Practice recording: a few seconds at least, and no fixed length. */
export const RETRY_MIN_SEC = 3;

export type RetryProblem = { message: string; take?: Take; permission?: boolean };

export function useRetry(session: Session | undefined, focus: RetryFocus | null, onSaved: () => void) {
  const { profile, patchProfile, updateSession } = useStore();
  const take = useTake(LONG_MAX_SEC, () => ensureAiConsent(profile, patchProfile), true);
  const [problem, setProblem] = useState<RetryProblem | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const target = asTarget(session?.target);

  const process = useCallback(
    async (t: Take) => {
      if (!session || !focus) return;
      setProblem(null);
      if (t.duration < RETRY_MIN_SEC) {
        return setProblem({ message: tr('Talk for at least {n} seconds so there is something to coach.', { n: RETRY_MIN_SEC }) });
      }
      setStep('upload');
      const timer = setTimeout(() => setStep('transcribe'), 900);
      try {
        const res = await transcribe(t.uri, target);
        clearTimeout(timer);
        if (countWords(res.text) < 3) {
          setStep(null);
          return setProblem({ message: tr('We could not hear enough speech. Try again a little closer to the mic.') });
        }
        setStep('analyze');
        // The normal analysis. Only its results are kept: the session it builds is never saved, and no audio is passed in.
        const built = await buildSession({
          transcript: res.text,
          segments: res.segments,
          context: session.context,
          source: 'voice',
          durationSec: res.duration ?? t.duration,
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
        setProblem({ message: e instanceof FriendlyError ? tr(e.message) : tr('Something went wrong. Please try again.'), take: t });
      }
    },
    [session, focus, target, updateSession, onSaved],
  );

  const start = useCallback(async () => {
    setProblem(null);
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However the take ends (stop button, time limit, leaving the app), what was said is coached.
    const t = await ended;
    if (t) process(t);
  }, [take, process]);

  const retryUpload = useCallback(() => {
    if (problem?.take) process(problem.take);
  }, [problem, process]);

  const error = problem?.message || take.error;
  return {
    recording: take.recording,
    starting: take.starting,
    stopping: take.stopping,
    seconds: take.seconds,
    level: take.level,
    step,
    error,
    canRetryUpload: !!problem?.take,
    denied: take.denied,
    start,
    stop: take.stop,
    retryUpload,
    target,
  };
}
