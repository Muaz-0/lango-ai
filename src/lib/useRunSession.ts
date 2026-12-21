import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { buildSession } from './pipeline';
import { useStore } from './store';
import type { Segment, Session, Word } from './types';
import type { ContextKey } from './theme';
import type { Target, Variety } from './target';
import type { Step } from '@/components/Analyzing';

export function useRunSession() {
  const router = useRouter();
  const { addSession } = useStore();
  const [step, setStep] = useState<Step | null>(null);
  // True while a sample is being analysed, so the loading screen does not talk about a recording.
  const [sample, setSample] = useState(false);

  const run = useCallback(
    async (input: { transcript: string; segments?: Segment[]; context: ContextKey; source: Session['source']; durationSec?: number | null; target?: Target; variety?: Variety; audioUri?: string | null; words?: Word[]; rid?: string; skillId?: string }, opts?: { replace?: boolean }) => {
      setSample(input.source === 'sample');
      setStep('analyze');
      try {
        const session = await buildSession(input);
        await addSession(session);
        const target = { pathname: '/session/[id]' as const, params: { id: session.id, fresh: '1' } };
        if (opts?.replace) router.replace(target);
        else router.push(target);
      } finally {
        setStep(null);
        setSample(false);
      }
    },
    [addSession, router],
  );

  return { step, setStep, sample, run };
}
