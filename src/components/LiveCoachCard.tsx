// The Live Coach on Home: the first thing there. Off: one tap turns it on. On: what it is doing, in plain
// words, and the way to turn it off. Every sentence says only what is true and tested on this device.
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { useLiveCoach } from '@/lib/liveCoach';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

/**
 * Where the Live Coach listens, said honestly. Phone apps: listening with the screen locked has not been
 * tested on a real phone yet, so the app does not say it.
 */
export const LIVE_WHERE = Platform.OS === 'web' ? 'Keep this page open while it listens.' : 'It listens while Lango is open.';

export function LiveCoachCard() {
  const { t } = useT();
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  const note = live.note === 'mic' ? t('Lango could not open the microphone. Allow it and try again.') : live.note === 'load' ? t('Live Coach could not be loaded. Check your connection and try again.') : live.note === 'lost' ? t('Part of what was heard could not be sent. Check your connection.') : '';

  // It sits inside the brand-coloured top of Home, so it is a white card and its note is white.
  const noteLine = note ? <T size={13} color={colors.white} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{note}</T> : null;

  if (!live.on) {
    return (
      <View>
        <Pressable onPress={() => { tap('medium'); turn(true); }} accessibilityRole="button" accessibilityLabel={t('Turn on Lango in your next meeting')} style={({ pressed }) => [styles.off, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
          {/* A still ring around the button says "this one listens" without an animation that never ends. */}
          <View style={styles.halo}><View style={styles.icon}><Ionicons name="radio" size={24} color={colors.white} /></View></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={16} style={{ lineHeight: 22 }}>{t('Turn on Lango in your next meeting')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('Then see how you performed.')}</T>
            {/* Where it can listen, said before it is turned on. */}
            <T size={11} color={colors.inkFaint} style={{ marginTop: 3 }}>{t(LIVE_WHERE)}</T>
          </View>
        </Pressable>
        {noteLine}
      </View>
    );
  }
  return (
    <View style={styles.on} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.icon, { backgroundColor: colors.brandSoft }]}><Ionicons name={live.listening ? 'radio' : 'pause'} size={24} color={colors.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={17}>{t(live.listening ? 'Live Coach is listening' : 'Live Coach is paused')}</T>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t(live.listening ? LIVE_WHERE : 'It goes on when the microphone is free again.')}</T>
        </View>
      </View>
      {live.saved > 0 ? (
        <T w="medium" size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>
          {live.saved === 1 ? t('1 conversation added to your report.') : t('{n} conversations added to your report.', { n: live.saved })}
        </T>
      ) : null}
      {note ? <T size={13} color={colors.brandDark} style={{ marginTop: 8 }}>{note}</T> : null}
      <Pressable onPress={() => { tap(); turn(false); }} accessibilityRole="button" accessibilityLabel={t('Turn off Live Coach')} style={({ pressed }) => [styles.stop, { opacity: pressed ? 0.85 : 1 }]}>
        <Ionicons name="stop" size={15} color={colors.white} />
        <T w="semibold" size={14} color={colors.white}>{t('Turn off Live Coach')}</T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  off: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.lg, padding: 14, backgroundColor: colors.card },
  icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  halo: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16 },
  stop: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.ink, borderRadius: radius.pill, minHeight: 44, paddingHorizontal: 16 },
});
