import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Logo, T, inputText } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';
import { TargetPicker } from '@/components/TargetPicker';
import { NativeQuestion } from '@/components/NativePicker';
import type { Lang } from '@/lib/i18n';
import { asTarget, isVariety, type Target, type Variety } from '@/lib/target';
import { useT } from '@/lib/useT';
import { useStore } from '@/lib/store';
import { PRIVACY_URL } from '@/lib/consent';
import { TourPopup, firstTourDue } from '@/components/TourPopup';
import { colors, CONTEXTS, ContextKey, fonts, radius } from '@/lib/theme';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }[] = [
  { icon: 'mic', title: 'Talk like you normally do', body: 'Record a real conversation or a quick practice answer.' },
  { icon: 'sparkles', title: 'Get coached in seconds', body: 'Grammar, filler words, pronunciation and better phrasing.' },
  { icon: 'trending-up', title: 'Watch yourself improve', body: 'Daily scores, streaks and the habits to fix next.' },
];

export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { saveProfile, profile } = useStore();
  const { t } = useT();
  const [name, setName] = useState(profile?.name || '');
  const [tour, setTour] = useState(false);
  // The first time Lango opens on this device, show the one minute tour.
  useEffect(() => {
    if (profile) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Open once the page has painted, so the tour never fades in over a half drawn screen.
    firstTourDue().then((due) => { if (due && live) timer = setTimeout(() => live && setTour(true), 700); });
    return () => { live = false; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [goal, setGoal] = useState<ContextKey>(profile?.goal || 'casual');
  const [target, setTarget] = useState<Target>(asTarget(profile?.target));
  const [variety, setVariety] = useState<Variety>(isVariety(profile?.variety) ? profile.variety : 'msa');
  // Someone who already has a profile keeps their choice; a new learner answers once.
  const [native, setNative] = useState<Lang | null>(profile?.native ?? null);
  const ok = name.trim().length >= 1;
  const info = () => ({ ...profile, name: name.trim().slice(0, 30), goal, target, variety, ...(native ? { native } : null), createdAt: profile?.createdAt || Date.now() });

  const start = async () => {
    await saveProfile(info());
    router.replace('/practice');
  };

  const seeSample = async () => {
    if (ok) await saveProfile(info());
    router.replace('/demo');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.brand }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" bounces={false}>
        <LinearGradient colors={['#F0386A', colors.brand, '#D61F52']} style={[styles.hero, { paddingTop: insets.top + 14 }]}>
          <View style={{ alignItems: 'flex-end', marginBottom: 22 }}>
            <LangSwitch light />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Logo size={64} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={34} color={colors.white} style={{ lineHeight: 40 }}>Lango AI</T>
              <T size={14} color="rgba(255,255,255,0.92)">{t('Speak smarter. Learn faster.')}</T>
            </View>
          </View>
          <T w="bold" size={26} color={colors.white} style={{ marginTop: 34, lineHeight: 34 }}>
            {t('Turn daily conversations into fluency.')}
          </T>
          <T size={15} color="rgba(255,255,255,0.9)" style={{ marginTop: 8 }}>
            {t('Smarter than practice. Personal like a coach.')}
          </T>
          <Pressable onPress={() => setTour(true)} style={({ pressed }) => [styles.tour, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Watch the 1 minute tour')}>
            <Ionicons name="play" size={16} color={colors.brand} />
            <T w="semibold" size={14} color={colors.brand}>{t('Watch the 1 minute tour')}</T>
          </Pressable>
        </LinearGradient>

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
          {POINTS.map((p) => (
            <View key={p.title} style={styles.point}>
              <View style={styles.pointIcon}><Ionicons name={p.icon} size={20} color={colors.brand} /></View>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={15}>{t(p.title)}</T>
                <T size={13} color={colors.inkSoft}>{t(p.body)}</T>
              </View>
            </View>
          ))}

          <T w="semibold" size={15} style={{ marginTop: 22, marginBottom: 8 }}>{t('What should we call you?')}</T>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('Your first name')}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, inputText(name, t('Your first name'))]}
            autoCapitalize="words"
            returnKeyType="done"
            maxLength={30}
            onSubmitEditing={() => ok && start()}
          />

          <T w="semibold" size={15} style={{ marginTop: 20, marginBottom: 10 }}>{t('Which language do you want to speak better?')}</T>
          <TargetPicker target={target} variety={variety} onChange={(tg, v) => { setTarget(tg); setVariety(v); }} />

          <T w="semibold" size={15} style={{ marginTop: 20, marginBottom: 4 }}>{t('Is English your native language?')}</T>
          <T size={12} color={colors.inkSoft} style={{ marginBottom: 10 }}>{t('Lango explains your mistakes and writes your practice sentences in your own language.')}</T>
          <NativeQuestion value={native} onChange={setNative} />

          <T w="semibold" size={15} style={{ marginTop: 20, marginBottom: 10 }}>{t('Where do you want to sound better?')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CONTEXTS.map((c) => (
              <Chip key={c.key} label={t(c.label)} icon={c.icon as any} active={goal === c.key} onPress={() => setGoal(c.key)} />
            ))}
          </View>

          <Button label={t('Start my first practice')} icon="arrow-forward" onPress={start} disabled={!ok} style={{ marginTop: 28 }} />
          <Pressable onPress={seeSample} style={({ pressed }) => [styles.sample, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={t('See a sample analysis first')}>
            <Ionicons name="play-circle" size={22} color={colors.brand} />
            <T w="semibold" size={15} color={colors.brand}>{t('Just looking? See a sample analysis')}</T>
          </Pressable>
          <T size={12} color={colors.inkFaint} style={{ textAlign: 'center', marginTop: 12 }}>
            {t('No account needed. Your history stays on this device.')}
          </T>
          <Pressable onPress={() => router.push({ pathname: '/account', params: { from: 'welcome' } })} accessibilityRole="button" hitSlop={8}>
            <T w="semibold" size={13} color={colors.brand} style={{ textAlign: 'center', marginTop: 10 }}>{t('Already have an account? Sign in')}</T>
          </Pressable>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} accessibilityRole="link" hitSlop={8}>
            <T w="semibold" size={12} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 6, textDecorationLine: 'underline' }}>{t('Privacy policy')}</T>
          </Pressable>
        </View>
      </ScrollView>
      <TourPopup visible={tour} onClose={() => setTour(false)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 26, paddingBottom: 46 },
  sheet: { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 30, borderTopRightRadius: 30, marginTop: -24, padding: 24 },
  point: { flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 14 },
  pointIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  tour: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 16, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 22, backgroundColor: colors.white },
  sample: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, marginTop: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.brandSoft, backgroundColor: colors.card },
  input: { height: 54, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 16, fontSize: 16, fontFamily: fonts.medium, color: colors.ink },
});
