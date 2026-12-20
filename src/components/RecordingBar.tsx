// One bar for the take that is running, shown over every screen. While it is there the microphone
// is on, wherever the learner has walked to in the app, and Stop is always one tap away.
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, fmtTime, tap } from './ui';
import { useActiveRecording } from '@/lib/activeRecording';
import { colors, radius, shadow } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** How much room the bar takes at the top of the screen, so no heading hides behind it. */
export const RECORDING_BAR_SPACE = 60;

export function RecordingBar() {
  const active = useActiveRecording();
  const inset = useSafeAreaInsets();
  const startedAt = active?.startedAt ?? 0;
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000))), 500);
    return () => clearInterval(t);
  }, [startedAt]);
  if (!active) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: inset.top + (Platform.OS === 'web' ? 10 : 6) }]}>
      <View style={styles.bar}>
        <View style={styles.dot} />
        <View style={{ flex: 1 }}>
          <T w="semibold" size={13} color={colors.white} numberOfLines={1}>{active.label}</T>
          <T size={11} color="rgba(255,255,255,0.75)">{tr('Recording {time}', { time: fmtTime(startedAt ? seconds : 0) })}</T>
        </View>
        <Pressable
          onPress={() => { tap('medium'); active.stop(); }}
          style={styles.stop}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={tr('Stop recording')}
        >
          <Ionicons name="stop" size={14} color={colors.ink} />
          <T w="bold" size={13} color={colors.ink}>{tr('Stop')}</T>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 14, zIndex: 50 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', maxWidth: 520, backgroundColor: colors.ink, borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 14, ...shadow },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.grammar },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.white, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
});
