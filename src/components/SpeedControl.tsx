// Playback speed for the learner's own recordings: Slower 0.5x, Slightly slower 0.75x, Normal 1x and
// Faster 1.25x. The choice is saved on the profile and used for every recording played afterwards
// (see setClipRate in clips.ts). The voice's pitch is kept natural where the player supports it.
import { Pressable, StyleSheet, View } from 'react-native';
import { T, tap } from './ui';
import { PLAYBACK_RATES, stopClip } from '@/lib/clips';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';

const NAMES: Record<number, string> = { 0.5: 'Slower', 0.75: 'Slightly slower', 1: 'Normal', 1.25: 'Faster' };

export function SpeedControl() {
  const { profile, patchProfile } = useStore();
  const current = profile?.playbackRate ?? 1;
  return (
    <View>
      <T w="semibold" size={12} color={colors.inkSoft} style={{ marginBottom: 6 }}>{tr('Playback speed')}</T>
      <View style={styles.row} accessibilityRole="radiogroup">
        {PLAYBACK_RATES.map((r) => {
          const on = r === current;
          return (
            <Pressable
              key={r}
              onPress={() => { if (!on) { tap(); stopClip(); patchProfile({ playbackRate: r }); } }}
              style={[styles.opt, on && styles.on]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${tr(NAMES[r])} ${r}x`}
            >
              <T w="bold" size={13} color={on ? colors.white : colors.ink}>{`${r}x`}</T>
              <T size={10} color={on ? 'rgba(255,255,255,0.85)' : colors.inkFaint} numberOfLines={1}>{tr(NAMES[r])}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 4, gap: 4 },
  opt: { flex: 1, alignItems: 'center', paddingVertical: 7, paddingHorizontal: 2, borderRadius: radius.sm },
  on: { backgroundColor: colors.brand },
});
