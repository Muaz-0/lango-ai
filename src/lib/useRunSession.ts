import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { buildSession } from './pipeline';
import { useStore } from './store';
import type { Segment, Session } from './types';
import type { ContextKey } from './theme';
import type { Step } from '@/components/Analyzing';

export function useRunSession() {
  const router = useRouter();
  const { addSession } = useStore();
  const [step, setStep] = useState<Step | null>(null);

  const run = useCallback(
    async (input: { transcript: string; segments?: Segment[]; context: ContextKey; source: Session['source']; durationSec?: number | null }) => {
      setStep('analyze');
      try {
        const session = await buildSession(input);
        await addSession(session);
        router.push({ pathname: '/session/[id]', params: { id: session.id, fresh: '1' } });
      } finally {
        setStep(null);
      }
    },
    [addSession, router],
  );

  return { step, setStep, run };
}
