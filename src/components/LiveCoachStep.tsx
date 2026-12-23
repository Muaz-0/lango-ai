// The step after the introduction: turning on the Live Coach, the main idea of Lango. One screen, few words.
// "Turn on Live Coach" asks for the AI agreement and the microphone, then starts listening; "Not now" turns
// nothing on. It says only what is true on this device (see LIVE_WHERE).
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T } from './ui';
import { LIVE_WHERE } from './LiveCoachCard';
import { useLiveCoach } from '@/lib/liveCoach';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'power', text: 'Turn it on once. No need to press Record for every conversation.' },
  { icon: 'radio', text: 'A sign stays on screen while it listens. Turn it off any time.' },
  { icon: 'people', text: 'Tell the people you talk with that Lango is listening.' },
];

export function LiveCoachStep({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    const ok = await turn(true);
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 24 }]} bounces={false}>
        <LinearGradient colors={['#F4477A', colors.brand, '#D61F52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.badge}>
          <Ionicons name="radio" size={40} color={colors.white} />
        </LinearGradient>
        <T w="bold" size={12} color={colors.brand} style={{ marginTop: 20, letterSpacing: 1 }}>{t('Live Coach').toUpperCase()}</T>
        <T w="extrabold" size={28} style={{ marginTop: 6, lineHeight: 35, textAlign: 'center' }} accessibilityRole="header">{t('Turn on your Live Coach')}</T>
        <T size={16} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 24, textAlign: 'center' }}>
          {t('It listens to your meetings and work conversations, and turns them into your weekly report.')}
        </T>
        <View style={styles.points}>
          {POINTS.map((p) => (
            <View key={p.icon} style={styles.point}>
              <View style={styles.pointIcon}><Ionicons name={p.icon} size={18} color={colors.brand} /></View>
              <T size={15} style={{ flex: 1, lineHeight: 21 }}>{t(p.text)}</T>
            </View>
          ))}
        </View>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 14, textAlign: 'center' }}>{t(LIVE_WHERE)}</T>
        {live.note === 'mic' || live.note === 'load' ? <T size={13} color={colors.brandDark} style={{ marginTop: 10, textAlign: 'center' }}>{t(live.note === 'mic' ? 'Lango could not open the microphone. Allow it and try again.' : 'Live Coach could not be loaded. Check your connection and try again.')}</T> : null}
        <View style={{ flex: 1, minHeight: 20 }} />
        <Button label={t('Turn on Live Coach')} icon="radio" onPress={start} loading={busy} style={{ alignSelf: 'stretch' }} />
        <Button label={t('Not now')} variant="ghost" onPress={onDone} disabled={busy} style={{ alignSelf: 'stretch', marginTop: 6 }} />
        <T size={12} color={colors.inkSoft} style={{ marginTop: 6, textAlign: 'center' }}>{t('You can also record one conversation yourself with the Record button.')}</T>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  points: { alignSelf: 'stretch', marginTop: 22, gap: 10 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.md, padding: 14 },
  pointIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
