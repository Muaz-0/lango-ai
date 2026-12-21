// One tap to the magic moment: opens a sample analysis straight away, no signup.
// Shareable link: /demo
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useStore } from '@/lib/store';
import { useRunSession } from '@/lib/useRunSession';
import { SAMPLES } from '@/lib/samples';
import { Analyzing } from '@/components/Analyzing';
import { Loading } from '@/components/Loading';
import { colors } from '@/lib/theme';

export default function Demo() {
  const { ready, profile, saveProfile } = useStore();
  const { run } = useRunSession();
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    (async () => {
      if (!profile) await saveProfile({ name: '', goal: 'professional', createdAt: Date.now() });
      const s = SAMPLES[0];
      await run({ transcript: s.text, context: s.context, source: 'sample' }, { replace: true });
    })();
  }, [ready, profile, saveProfile, run]);

  if (!ready) return <Loading />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Analyzing step="analyze" sample />
    </View>
  );
}
