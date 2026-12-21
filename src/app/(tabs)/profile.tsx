import { useState } from 'react';
import { dirIcon, hasArabic, langInText, ltr, startSpace } from '@/lib/i18n';
import Constants from 'expo-constants';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Card, Chip, Collapse, IconBadge, Logo, Screen, SectionTitle, T, tap } from '@/components/ui';
import { getHealth, Health, hasApi } from '@/lib/api';
import { confirm, shareText, shareUrl } from '@/lib/share';
import { TourPopup } from '@/components/TourPopup';
import { ReminderCard } from '@/components/ReminderCard';
import { signOut, useAccount } from '@/lib/account';
import { useStats, useStore } from '@/lib/store';
import { arFonts, colors, CONTEXTS, fonts, radius, shadow } from '@/lib/theme';
import { LangSwitch } from '@/components/LangSwitch';
import { TargetPicker } from '@/components/TargetPicker';
import { NativePicker, NATIVE_NAMES } from '@/components/NativePicker';
import { usePracticeLanguage } from '@/lib/usePractice';
import { targetName, varietyLabel } from '@/lib/target';
import { useT } from '@/lib/useT';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';
import { SlowVoiceRow, VoiceSettingRow } from '@/components/Voice';
import { PRIVACY_URL } from '@/lib/consent';


export default function Profile() {
  const { account } = useAccount();
  const router = useRouter();
  const { profile, patchProfile, resetAll } = useStore();
  const [tour, setTour] = useState(false);
  const st = useStats();
  const { t, lang } = useT();
  const { target, variety, setPractice } = usePracticeLanguage();
  const [name, setName] = useState(profile?.name || '');
  const [health, setHealth] = useState<Health | null | undefined>(undefined);

  // The connection is checked when the learner taps the row, never just because Profile opened.
  const [checking, setChecking] = useState(false);
  const checkConnection = () => {
    if (checking) return;
    setChecking(true);
    getHealth().then(setHealth).finally(() => setChecking(false));
  };

  if (!profile) return null;
  const initial = (profile.name || 'L').trim().charAt(0).toUpperCase();
  const coachOnline = Boolean(health?.analysis);

  const saveName = () => {
    const n = name.trim().slice(0, 30);
    if (n && n !== profile.name) patchProfile({ name: n });
    else setName(profile.name);
  };

  const invite = async () => {
    const url = shareUrl();
    await shareText(t('I am practicing my spoken {language} with Lango AI. It listens to how you talk and coaches you on grammar, filler words and pronunciation.{url}', { language: langInText(targetName(target)), url: url ? ` ${url}` : '' }));
  };


  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Profile')}</T>

        <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
          <View style={styles.avatar}><T w="bold" size={34} color={colors.white} style={{ lineHeight: 42 }}>{initial}</T></View>
          <TextInput
            value={name}
            onChangeText={setName}
            onBlur={saveName}
            onSubmitEditing={saveName}
            style={[styles.name, hasArabic(name) ? { fontFamily: arFonts.bold } : null]}
            maxLength={30}
            accessibilityLabel={t('Your name')}
            returnKeyType="done"
          />
          <T size={12} color={colors.inkFaint}>{t('Tap your name to edit')}</T>
          <View style={{ flexDirection: 'row', marginTop: 18, alignSelf: 'stretch' }}>
            <Stat value={`${st.streak}`} label={t('Day streak')} />
            <Stat value={`${st.all.sessions}`} label={t('Sessions')} />
            <Stat value={st.all.avg ? `${st.all.avg}` : '-'} label={t('Avg score')} />
          </View>
        </Card>

        <SectionTitle>{t('Practice goal')}</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CONTEXTS.map((c) => (
            <Chip key={c.key} label={t(c.label)} icon={c.icon as any} active={profile.goal === c.key} onPress={() => patchProfile({ goal: c.key })} />
          ))}
        </View>

        <SectionTitle>{t('Settings')}</SectionTitle>
        {/* Each language opens on tap and shows its current choice while closed, so Profile stays short. */}
        <Collapse title={t('Language to practice')} icon="mic" summary={target === 'ar' ? t(varietyLabel(variety)) : t(targetName(target))} style={{ marginTop: 0 }}>
          <TargetPicker target={target} variety={variety} onChange={setPractice} />
        </Collapse>
        <Collapse title={t('App language')} icon="language" summary={NATIVE_NAMES[lang]}>
          <LangSwitch />
        </Collapse>
        <Collapse title={t('Your native language')} icon="home" summary={NATIVE_NAMES[profile.native ?? lang]} style={{ marginBottom: 10 }}>
          <T size={12} color={colors.inkSoft} style={{ marginBottom: 8 }}>{t('Explanations, translations and practice sentences use this language.')}</T>
          <NativePicker value={profile.native ?? lang} onChange={(l) => patchProfile({ native: l })} />
        </Collapse>
        <VoiceSettingRow />
        <SlowVoiceRow />

        <SectionTitle>{t('Your progress')}</SectionTitle>
        <Row icon="trophy" color={colors.gold} bg={colors.goldSoft} title={t('Practice library')} onPress={() => router.push('/library')} />
        <Row icon="stats-chart" color={colors.violet1} bg={colors.vocabSoft} title={t('Weekly report')} onPress={() => router.push('/weekly')} />
        <Row icon="person-circle" color={colors.brand} bg={colors.brandSoft} title={account ? t('Account') : t('Create a free account')} sub={account ? account.email : t('Optional. Keep your progress on all your devices.')} onPress={() => router.push('/account')} />
        <Collapse
          title={t('Practice reminders')}
          icon="alarm-outline"
          summary={profile.reminder ? `${String(profile.reminder.hour).padStart(2, '0')}:${String(profile.reminder.minute).padStart(2, '0')}` : t('Off')}
          style={{ marginBottom: 10 }}
        >
          <ReminderCard bare />
        </Collapse>

        <SectionTitle>{t('More')}</SectionTitle>
        {TEXT_NUMBER ? (
          <Row icon="chatbubbles" color={colors.brand} bg={colors.brandSoft} title={t('Coach me over iMessage')} sub={ltr(prettyNumber())} onPress={openTextCoach} />
        ) : null}
        <Row icon="gift" color={colors.good} bg={colors.goodSoft} title={t('Invite a friend')} onPress={invite} />
        <Row icon="play-circle" color={colors.violet1} bg={colors.vocabSoft} title={t('Show the welcome tour')} onPress={() => router.push('/welcome')} />
        <Row icon="videocam" color={colors.brand} bg={colors.brandSoft} title={t('Watch the 1 minute tour')} onPress={() => setTour(true)} />
        <Pressable onPress={checkConnection} disabled={!hasApi || checking} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={t('AI coach')}>
          <IconBadge icon="pulse" color={coachOnline ? colors.good : colors.inkFaint} bg={coachOnline ? colors.goodSoft : colors.cardMuted} />
          <View style={[{ flex: 1 }, startSpace(14)]}>
            <T w="semibold" size={15}>{t('AI coach')}</T>
            <T size={13} color={colors.inkSoft}>
              {t(!hasApi ? 'Not connected in this build. Quick checks still work.' : checking ? 'Checking connection...' : health === undefined ? 'Tap to check the connection' : coachOnline ? 'Online and ready' : 'Offline right now. Quick checks still work.')}
            </T>
          </View>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: checking ? colors.gold : health === undefined ? colors.line : coachOnline ? colors.good : colors.inkFaint }} />
        </Pressable>
        <Row icon="chatbox-ellipses" color={colors.brand} bg={colors.brandSoft} title={t('Send feedback')} onPress={() => router.push('/feedback')} />
        <Row icon="shield-checkmark" color={colors.vocab} bg={colors.vocabSoft} title={t('Privacy policy')} onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} />
        <Row
          icon="trash"
          color={colors.grammar}
          bg={colors.grammarSoft}
          title={t('Erase my data')}
          sub={t('Delete your profile, sessions and recordings on this device')}
          onPress={async () => {
            if (await confirm('Erase everything?', 'This deletes your profile, every session and every recording on this device. It cannot be undone.', 'Erase')) {
              // Sign out first, so the empty device is never synced over the account's copy.
              await signOut();
              await resetAll();
              router.replace('/welcome');
            }
          }}
        />


        <View style={{ alignItems: 'center', marginTop: 30, gap: 6 }}>
          <View style={{ backgroundColor: colors.brand, borderRadius: 14, padding: 8 }}><Logo size={30} /></View>
          <T w="semibold" size={14}>Lango AI</T>
          <T size={12} color={colors.inkFaint}>{t('Version {v}', { v: Constants.expoConfig?.version || '1.0.0' })}</T>
        </View>
      </ScrollView>
      <TourPopup visible={tour} onClose={() => setTour(false)} />
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T w="bold" size={22} style={{ lineHeight: 28 }}>{value}</T>
      <T size={12} color={colors.inkSoft}>{label}</T>
    </View>
  );
}

function Row({ icon, color, bg, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={title}>
      <IconBadge icon={icon} color={color} bg={bg} />
      <View style={[{ flex: 1 }, startSpace(14)]}>
        <T w="semibold" size={15}>{title}</T>
        {sub ? <T size={13} color={colors.inkSoft}>{sub}</T> : null}
      </View>
      <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 78, height: 78, borderRadius: 39, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink, textAlign: 'center', marginTop: 12, paddingVertical: 4, minWidth: 160 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, padding: 12, marginBottom: 10, ...shadow },
});
