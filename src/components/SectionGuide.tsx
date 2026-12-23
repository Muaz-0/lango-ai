// Every tab has the same small compass: a tap says, in three short lines, how to use that page. Home has the
// longer guide (GuideTour). Only words and icons: nothing here calls the network or records.
import { useEffect } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from './ui';
import { openSection, type Section } from '@/lib/guide';
import { colors, radius, shadowLg } from '@/lib/theme';
import { useT } from '@/lib/useT';

type Line = { icon: keyof typeof Ionicons.glyphMap; text: string };

const PAGES: Record<Section, { title: string; lines: Line[] }> = {
  practice: {
    title: 'Practice',
    lines: [
      { icon: 'albums', text: 'Pick one: meeting, presentation or your mistakes.' },
      { icon: 'mic', text: 'Say the better sentence. Lango checks it.' },
      { icon: 'trophy', text: 'Right sentences earn points and raise your league.' },
    ],
  },
  record: {
    title: 'Record',
    lines: [
      { icon: 'mic', text: 'Tap the mic and talk.' },
      { icon: 'stop-circle', text: 'Tap stop when you finish.' },
      { icon: 'sparkles', text: 'See your mistakes, then practice them.' },
    ],
  },
  performance: {
    title: 'My performance',
    lines: [
      { icon: 'stats-chart', text: 'Tap a colour to see your mistakes.' },
      { icon: 'calendar', text: 'Switch between today, week, month and 6 months.' },
      { icon: 'albums', text: 'Your recordings are in Profile, under Records.' },
    ],
  },
  profile: {
    title: 'Profile',
    lines: [
      { icon: 'language', text: 'Choose your language and your goal.' },
      { icon: 'albums', text: 'Records keeps every recording and its corrections.' },
      { icon: 'videocam', text: 'Watch the 1 minute tour any time.' },
    ],
  },
};

export function SectionGuideButton({ section, disabled }: { section: Section; disabled?: boolean }) {
  const { t } = useT();
  return (
    <Pressable
      onPress={() => { tap(); openSection(section); }}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={t('Guide')}
      style={({ pressed }) => [styles.button, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Ionicons name="compass-outline" size={22} color={colors.brand} />
    </Pressable>
  );
}

export function SectionSheet({ section }: { section: Section }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const page = PAGES[section];
  const close = () => openSection(null);
  // Another page opened under it (a tab, a notification): it closes.
  useEffect(() => {
    const at = path;
    return () => { if (at) openSection(null); };
  }, [path]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { openSection(null); return true; });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') openSection(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} accessibilityViewIsModal role="dialog" aria-modal aria-label={t(page.title)}>
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={close} accessible={false} tabIndex={-1} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
        <T w="bold" size={19} accessibilityRole="header">{t(page.title)}</T>
        {page.lines.map((l) => (
          <View key={l.text} style={styles.line}>
            <View style={styles.icon}><Ionicons name={l.icon} size={20} color={colors.brand} /></View>
            <T w="medium" size={15} style={{ flex: 1, minWidth: 0 }}>{t(l.text)}</T>
          </View>
        ))}
        <Pressable onPress={() => { tap(); close(); }} accessibilityRole="button" style={({ pressed }) => [styles.ok, { opacity: pressed ? 0.9 : 1 }]}>
          <T w="bold" size={15} color={colors.white}>{t('Got it')}</T>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  root: { justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(14,16,32,0.6)' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 20, paddingTop: 18, ...shadowLg },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  ok: { marginTop: 18, minHeight: 48, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
