import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { T, tap } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { speak, stopSpeaking, useSpeaker } from '@/lib/voice';
import { useStore } from '@/lib/store';
import { startSpace, tr } from '@/lib/i18n';
import type { Target } from '@/lib/target';

/** Is the voice coach on? It is on unless the learner turned it off. */
export function useVoiceSetting() {
  const { profile, saveProfile } = useStore();
  const on = profile?.voice !== false;
  const set = (v: boolean) => {
    if (!v) stopSpeaking();
    if (profile) saveProfile({ ...profile, voice: v });
  };
  return { on, set };
}

/** Slower reading for learners. Off unless turned on. */
export function useSlowVoice() {
  const { profile, saveProfile } = useStore();
  const on = profile?.slowVoice === true;
  const set = (v: boolean) => { if (profile) saveProfile({ ...profile, slowVoice: v }); };
  return { on, set };
}

/** Round speaker button that reads a sentence aloud. */
export function ListenButton({ id, text, label: rawLabel, compact, target = 'en' }: { id: string; text: string; label?: string; compact?: boolean; target?: Target }) {
  const { playingKey, loadingKey } = useSpeaker();
  const playing = playingKey === id;
  const loading = loadingKey === id;
  const icon = playing ? 'stop' : 'volume-high';
  const label = rawLabel ?? tr('Listen');
  const a11y = playing ? tr('Stop') : `${label}: ${text}`;
  if (compact) {
    return (
      <Pressable onPress={() => { tap(); speak(id, text, target); }} hitSlop={10} style={[styles.mini, playing && styles.miniOn]} accessibilityRole="button" accessibilityLabel={a11y}>
        {loading ? <ActivityIndicator size="small" color={colors.good} /> : <Ionicons name={icon} size={16} color={playing ? colors.white : colors.good} />}
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => { tap(); speak(id, text, target); }} style={({ pressed }) => [styles.listen, playing && styles.listenOn, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={a11y}>
      {loading ? <ActivityIndicator size="small" color={playing ? colors.white : colors.good} /> : <Ionicons name={icon} size={18} color={playing ? colors.white : colors.good} />}
      <T w="semibold" size={14} color={playing ? colors.white : colors.good}>{loading ? tr('Loading voice') : playing ? tr('Stop') : label}</T>
    </Pressable>
  );
}

/** Small on/off pill shown beside a section title. */
export function VoiceToggle() {
  const { on, set } = useVoiceSetting();
  return (
    <Pressable onPress={() => { tap(); set(!on); }} style={[styles.pill, on ? styles.pillOn : styles.pillOff]} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={tr('Voice coach')}>
      <Ionicons name={on ? 'volume-high' : 'volume-mute'} size={15} color={on ? colors.good : colors.inkFaint} />
      <T w="semibold" size={12} color={on ? colors.good : colors.inkFaint}>{tr(on ? 'Voice on' : 'Voice off')}</T>
    </Pressable>
  );
}

/** Settings row with a real switch. */
export function VoiceSettingRow() {
  const { on, set } = useVoiceSetting();
  return (
    <View style={styles.row}>
      <View style={[styles.badge, { backgroundColor: on ? colors.goodSoft : colors.cardMuted }]}>
        <Ionicons name={on ? 'volume-high' : 'volume-mute'} size={20} color={on ? colors.good : colors.inkFaint} />
      </View>
      <View style={[{ flex: 1 }, startSpace(14)]}>
        <T w="semibold" size={15}>{tr('Voice coach')}</T>
        <T size={13} color={colors.inkSoft}>{tr(on ? 'Hear your corrections read aloud' : 'Corrections stay silent')}</T>
      </View>
      {/* Switches draw themselves left to right; mirroring them breaks the web version. */}
      <View style={{ direction: 'ltr' }}>
        <Switch value={on} onValueChange={(v) => { tap(); set(v); }} trackColor={{ true: colors.good, false: colors.line }} thumbColor={colors.white} accessibilityLabel={tr('Voice coach')} />
      </View>
    </View>
  );
}

/** Settings row: read everything a little slower. */
export function SlowVoiceRow() {
  const { on, set } = useSlowVoice();
  return (
    <View style={styles.row}>
      <View style={[styles.badge, { backgroundColor: on ? colors.goodSoft : colors.cardMuted }]}>
        <Ionicons name="speedometer-outline" size={20} color={on ? colors.good : colors.inkFaint} />
      </View>
      <View style={[{ flex: 1 }, startSpace(14)]}>
        <T w="semibold" size={15}>{tr('Slower voice')}</T>
        <T size={13} color={colors.inkSoft}>{tr(on ? 'Sentences are read a little slower' : 'Sentences are read at normal speed')}</T>
      </View>
      <View style={{ direction: 'ltr' }}>
        <Switch value={on} onValueChange={(v) => { tap(); set(v); }} trackColor={{ true: colors.good, false: colors.line }} thumbColor={colors.white} accessibilityLabel={tr('Slower voice')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listen: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 14, height: 38, borderRadius: 12, backgroundColor: colors.goodSoft },
  listenOn: { backgroundColor: colors.good },
  mini: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  miniOn: { backgroundColor: colors.good },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 28, borderRadius: 14, borderWidth: 1 },
  pillOn: { backgroundColor: colors.goodSoft, borderColor: colors.goodSoft },
  pillOff: { backgroundColor: colors.card, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, padding: 12, marginBottom: 10, ...shadow },
  badge: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
