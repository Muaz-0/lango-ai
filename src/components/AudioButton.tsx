import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { colors } from '@/lib/theme';
import { playClip, useClip } from '@/lib/clips';
import { tr } from '@/lib/i18n';

/**
 * Plays one of the learner's own recordings (or the part between start and end).
 * When the recording is missing it says so instead of playing anything else.
 */
export function AudioButton({ id, audio, start, end, label, tone = 'brand', missing, style, compact }: {
  id: string;
  audio: string | null | undefined;
  start?: number | null;
  end?: number | null;
  label: string;
  tone?: 'brand' | 'bad' | 'good';
  /** Shown instead of the button when there is no recording. */
  missing?: string;
  style?: object;
  /** A round speaker icon beside a sentence. Shows nothing when there is no recording. */
  compact?: boolean;
}) {
  const { playing, loading } = useClip();
  const [gone, setGone] = useState(false);
  const on = playing === id;
  const busy = loading === id;
  const color = tone === 'bad' ? colors.grammar : tone === 'good' ? colors.good : colors.brand;
  const bg = tone === 'bad' ? colors.grammarSoft : tone === 'good' ? colors.goodSoft : colors.brandSoft;
  if (compact) {
    if (!audio) return null;
    if (gone) return <T size={11} color={colors.inkFaint} style={{ maxWidth: 130 }}>{tr('This recording is no longer on this device.')}</T>;
    return (
      <Pressable
        onPress={async () => { tap(); if (!(await playClip(id, audio, start, end))) setGone(true); }}
        hitSlop={8}
        style={({ pressed }) => [styles.round, { backgroundColor: on ? color : bg, opacity: pressed ? 0.8 : 1 }, style]}
        accessibilityRole="button"
        accessibilityLabel={on ? tr('Stop') : label}
      >
        {busy ? <ActivityIndicator size="small" color={on ? colors.white : color} /> : <Ionicons name={on ? 'stop' : 'volume-high'} size={18} color={on ? colors.white : color} />}
      </Pressable>
    );
  }
  if (!audio || gone) {
    return (
      <View style={[styles.btn, styles.off, style]}>
        <Ionicons name="volume-mute-outline" size={16} color={colors.inkFaint} />
        <T size={12} color={colors.inkFaint} style={{ flexShrink: 1 }}>{gone ? tr('This recording is no longer on this device.') : missing || tr('No recording yet')}</T>
      </View>
    );
  }
  return (
    <Pressable
      onPress={async () => {
        tap();
        const ok = await playClip(id, audio, start, end);
        if (!ok) setGone(true);
      }}
      style={({ pressed }) => [styles.btn, { backgroundColor: on ? color : bg, opacity: pressed ? 0.85 : 1 }, style]}
      accessibilityRole="button"
      accessibilityLabel={on ? tr('Stop') : label}
    >
      {busy ? <ActivityIndicator size="small" color={on ? colors.white : color} /> : <Ionicons name={on ? 'stop' : 'play'} size={16} color={on ? colors.white : color} />}
      <T w="semibold" size={13} color={on ? colors.white : color} style={{ flexShrink: 1 }}>{on ? tr('Stop') : label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999, alignSelf: 'flex-start', minHeight: 40 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  off: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
});
