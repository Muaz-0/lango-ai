// The two always-present pieces of the Live Coach in the app's frame:
//  - LiveCoachHost mounts the engine the first time the Live Coach is turned on, and keeps it for the rest
//    of the session so it can finish what it heard after it is turned off. Until then nothing of it is loaded:
//    no recorder, no code (useLiveSwitch fetches the code on the tap, and says so if that fails).
//  - LiveCoachBar is the sign that stays on screen while it is on: a bar above every page (it takes its own
//    space, so it covers nothing), with the way to turn it off.
import { lazy, Suspense } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from './ui';
import { setLive, useLiveCoach } from '@/lib/liveCoach';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

const Engine = lazy(() => import('./LiveCoachAgent').then((m) => ({ default: m.LiveCoachAgent })));

export function LiveCoachHost() {
  const { used } = useLiveCoach();
  return used ? <Suspense fallback={null}><Engine /></Suspense> : null;
}

export function LiveCoachBar() {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const live = useLiveCoach();
  if (!live.on) return null;
  const label = t(live.listening ? 'Live Coach is listening' : 'Live Coach is paused');
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 4 }]} accessibilityLiveRegion="polite">
      <View style={[styles.dot, !live.listening && { backgroundColor: colors.inkFaint }]} />
      <T w="semibold" size={13} color={colors.white} style={{ flex: 1 }} numberOfLines={1}>{label}</T>
      <Pressable onPress={() => { tap(); setLive({ on: false }); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Turn off Live Coach')} style={styles.off}>
        <T w="semibold" size={12} color={colors.white}>{t('Turn off')}</T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.ink, paddingHorizontal: 14, paddingBottom: 4, minHeight: 40 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand },
  off: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.16)' },
});
