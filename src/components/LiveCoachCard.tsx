// The Live Coach on Home: the first thing there. Off: one tap turns it on. On: what it is doing, in plain
// words, and the way to turn it off. Every sentence says only what is true and tested on this device.
// In a laptop browser that can keep a small window on top of other apps (liveFloat), the card offers the
// coach for a meeting: the small window sits over the call and Lango's tab waits behind it.
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { getLive, useLiveCoach } from '@/lib/liveCoach';
import { openFloat, useCanFloat, useFloat, type FloatWords } from '@/lib/liveFloat';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

/**
 * Where the Live Coach listens, said honestly. Phone apps: listening with the screen locked has not been
 * tested on a real phone yet, so the app does not say it.
 */
export const LIVE_WHERE = Platform.OS === 'web' ? 'Keep this page open while it listens.' : 'It listens while Lango is open.';

/** The same, where the small window can sit over a meeting: Lango's tab may be behind, but not closed. */
const MEETING_WHERE = 'Leave this tab open behind your meeting.';

export function LiveCoachCard() {
  const { t, rtl, lang } = useT();
  // The small window was asked for and the browser did not open it.
  const [refused, setRefused] = useState(false);
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  const floating = useFloat();
  const meeting = useCanFloat();
  const words = useMemo<FloatWords>(() => ({
    name: 'Lango',
    listening: t('Live Coach is listening'),
    paused: t('Live Coach is paused'),
    tip: t('Wear headphones so it hears only you.'),
    one: t('1 conversation added to your report.'),
    many: (n) => t('{n} conversations added to your report.', { n }),
    off: t('Turn off Live Coach'),
    lost: t('Part of what was heard could not be sent. Check your connection.'),
    mic: t('Lango could not open the microphone. Allow it and try again.'),
    close: t('Got it'),
    lang,
    rtl,
  }), [t, rtl, lang]);
  const float = async () => setRefused(!(await openFloat(words)));
  /** The tap that turns it on. The small window opens with it when the browser still counts the tap (no question was asked in between); if not, the card offers it. */
  const start = async () => {
    tap('medium');
    setRefused(false);
    if ((await turn(true)) && meeting && getLive().on) openFloat(words);
  };
  const note = live.note === 'mic' ? t('Lango could not open the microphone. Allow it and try again.') : live.note === 'load' ? t('Live Coach could not be loaded. Check your connection and try again.') : live.note === 'lost' ? t('Part of what was heard could not be sent. Check your connection.') : '';

  // It sits inside the brand-coloured top of Home, so it is a white card and its note is white.
  const noteLine = note ? <T size={13} color={colors.white} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{note}</T> : null;

  if (!live.on) {
    return (
      <View>
        <Pressable onPress={start} accessibilityRole="button" accessibilityLabel={t(meeting ? 'Take Lango into your next meeting' : 'Turn on Lango in your next meeting')} style={({ pressed }) => [styles.off, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
          {/* A still ring around the button says "this one listens" without an animation that never ends. */}
          <View style={styles.halo}><View style={styles.icon}><Ionicons name="radio" size={24} color={colors.white} /></View></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={16} style={{ lineHeight: 22 }}>{t(meeting ? 'Take Lango into your next meeting' : 'Turn on Lango in your next meeting')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t(meeting ? 'It can stay on top of your call while you talk. Then see how you performed.' : 'Then see how you performed.')}</T>
            {/* Where it can listen, said before it is turned on. */}
            <T size={11} color={colors.inkFaint} style={{ marginTop: 3 }}>{t(meeting ? MEETING_WHERE : LIVE_WHERE)}</T>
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
          <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t(!live.listening ? 'It goes on when the microphone is free again.' : floating ? 'It is on top of your meeting. Leave this tab open behind it.' : meeting ? MEETING_WHERE : LIVE_WHERE)}</T>
        </View>
      </View>
      {meeting ? (
        <View style={{ marginTop: 10, gap: 8 }}>
          <T size={13} color={colors.inkSoft}>{t('Wear headphones so it hears only you.')}</T>
          {floating ? null : (
            <Pressable onPress={() => { tap(); float(); }} accessibilityRole="button" style={({ pressed }) => [styles.float, { opacity: pressed ? 0.85 : 1 }]}>
              <Ionicons name="albums-outline" size={16} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>{t('Keep it on top of my meeting')}</T>
            </Pressable>
          )}
          {refused && !floating ? <T size={13} color={colors.brandDark} accessibilityLiveRegion="polite">{t('The small window could not open. Tap again.')}</T> : null}
        </View>
      ) : null}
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
  float: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.brandSoft, borderRadius: radius.pill, minHeight: 44, paddingHorizontal: 16 },
  stop: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.ink, borderRadius: radius.pill, minHeight: 44, paddingHorizontal: 16 },
});
