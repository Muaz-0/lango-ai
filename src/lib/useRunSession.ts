import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { buildSession } from './pipeline';
import { useStore } from './store';
import { keepAudio, keepWords } from './audioStore';
import type { ChallengeTag, Segment, Session, TimedWord } from './types';
import type { ContextKey } from './theme';
import type { Target, Variety } from './target';
import type { Step } from '@/components/Analyzing';

export function useRunSession() {
  const router = useRouter();
  const { addSession } = useStore();
  const [step, setStep] = useState<Step | null>(null);

  const run = useCallback(
    async (input: { transcript: string; segments?: Segment[]; context: ContextKey; source: Session['source']; durationSec?: number | null; target?: Target; variety?: Variety; challenge?: ChallengeTag; audioUri?: string | null; words?: TimedWord[] }, opts?: { replace?: boolean }) => {
      setStep('analyze');
      try {
        const { audioUri, words, ...rest } = input;
        const session = await buildSession(rest);
        // Keep the recording on this device, so the session can play back what was said. Optional:
        // the session is saved either way.
        if (audioUri) {
          const audio = await keepAudio(session.id, audioUri, 'audio/m4a', session.durationSec);
          if (audio) session.audio = audio;
          if (audio && words?.length) await keepWords(session.id, words);
        }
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
