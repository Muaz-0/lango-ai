// Loads a screen's code only when the screen opens. If the code cannot be fetched (a weak connection on
// the web), the learner sees a short message with Try again and a way on, never a blank screen.
import { useEffect, useState, type ComponentType } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, T } from './ui';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';

export function LazyScreen<P extends object>({ load, props, background, onGiveUp, light }: {
  load: () => Promise<ComponentType<P>>;
  props: P;
  background: string;
  /** The background is light, so the failure message is written in dark ink. */
  light?: boolean;
  /** Where to go if it still cannot load. */
  onGiveUp: () => void;
}) {
  const { t } = useT();
  const [Comp, setComp] = useState<ComponentType<P> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    load().then((c) => { if (live) setComp(() => c); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
    // `load` is a module-level function in every caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  if (Comp) return <Comp {...props} />;
  return (
    <View style={{ flex: 1, backgroundColor: background, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      {failed ? (
        <>
          <T w="semibold" size={16} color={light ? colors.ink : colors.white} style={{ textAlign: 'center' }}>{t('Something went wrong. Please try again.')}</T>
          <Button label={t('Try again')} icon="refresh" onPress={() => { setFailed(false); setAttempt((n) => n + 1); }} style={{ alignSelf: 'stretch', maxWidth: 320, width: '100%' }} />
          <Button label={t('Skip')} variant="dark" onPress={onGiveUp} style={{ alignSelf: 'stretch', maxWidth: 320, width: '100%' }} />
        </>
      ) : <ActivityIndicator color={colors.brand} />}
    </View>
  );
}
