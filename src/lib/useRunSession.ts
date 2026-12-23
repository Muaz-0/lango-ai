import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { buildSession } from './pipeline';
import { useStore } from './store';
import type { Segment, Session, Word } from './types';
import type { ContextKey } from './theme';
import type { Target, Variety } from './target';
import type { Step } from '@/components/Analyzing';
import type { VoiceNote } from './voiceId';

export function useRunSession() {
  const router = useRouter();
  const { addSession } = useStore();
  const [step, setStep] = useState<Step | null>(null);

  const run = useCallback(
    async (input: { transcript: string; segments?: Segment[]; context: ContextKey; source: Session['source']; durationSec?: number | null; target?: Target; variety?: Variety; audioUri?: string | null; words?: Word[]; rid?: string; skillId?: string; voiceId?: VoiceNote | null }, opts?: { replace?: boolean }) => {
      setStep('analyze');
      try {
        const session = await buildSession(input);
        await addSession(session);
        const target = { pathname: '/session/[id]' as const, params: { id: session.id, fresh: '1' } };
        if (opts?.replace) router.replace(target);
        else router.push(target);
      } finally {
        setStep(null);
      }
    },
    [addSession, router],
  );

  return { step, setStep, run };
}
