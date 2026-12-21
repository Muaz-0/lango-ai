import { useEffect, useState } from 'react';
import { dirIcon, hasArabic, langInText, ltr, startSpace } from '@/lib/i18n';
import Constants from 'expo-constants';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Card, Chip, IconBadge, Logo, Screen, SectionTitle, T, tap } from '@/components/ui';
import { getHealth, Health, hasApi } from '@/lib/api';
import { confirm, shareText, shareUrl } from '@/lib/share';
import { TourPopup } from '@/components/TourPopup';
import { ReminderCard } from '@/components/ReminderCard';
import { signOut, useAccount } from '@/lib/account';
import { useStats, useStore } from '@/lib/store';
import { arFonts, colors, CONTEXTS, fonts, radius, shadow } from '@/lib/theme';
import { LangSwitch } from '@/components/LangSwitch';
import { TargetPicker } from '@/components/TargetPicker';
import { NativePicker } from '@/components/NativePicker';
import { usePracticeLanguage } from '@/lib/usePractice';
import { targetName } from '@/lib/target';
import { useT } from '@/lib/useT';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';
import { SlowVoiceRow, VoiceSettingRow } from '@/components/Voice';
import { PRIVACY_URL } from '@/lib/consent';
import { Avatar } from '@/components/Avatar';
import { canPickPhoto, pickPhoto } from '@/lib/photo';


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

  useEffect(() => { getHealth().then(setHealth); }, []);

  if (!profile) return null;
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={() => { tap(); router.navigate('/home'); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
            <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.ink} />
          </Pressable>
          <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Profile')}</T>
        </View>

        <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
          <Avatar name={profile.name} photo={profile.photo} size={88} />
          {canPickPhoto ? (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Chip label={t(profile.photo ? 'Change photo' : 'Add a photo')} icon="camera" onPress={async () => { const p = await pickPhoto(); if (p) patchProfile({ photo: p }); }} />
              {profile.photo ? <Chip label={t('Remove')} icon="trash-outline" onPress={() => patchProfile({ photo: null })} /> : null}
            </View>
          ) : null}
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

        {TEXT_NUMBER ? (
          <>
            <SectionTitle>{t('Text your coach')}</SectionTitle>
            <Pressable onPress={() => { tap(); openTextCoach(); }} style={[styles.row, { borderWidth: 1.5, borderColor: colors.brandSoft }]}>
              <IconBadge icon="chatbubbles" color={colors.brand} bg={colors.brandSoft} />
              <View style={[{ flex: 1 }, startSpace(14)]}>
                <T w="semibold" size={15}>{t('Coach me over iMessage')}</T>
                <T size={13} color={colors.inkSoft}>{t('Text {number} any sentence to get it corrected. On iPhone, send a voice note and get a spoken reply.', { number: ltr(prettyNumber()) })}</T>
              </View>
              <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
            </Pressable>
          </>
        ) : null}

        <SectionTitle>{t('Settings')}</SectionTitle>
        <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconBadge icon="mic" color={colors.brand} bg={colors.brandSoft} />
            <View style={[{ flex: 1 }, startSpace(14)]}>
              <T w="semibold" size={15}>{t('Language to practice')}</T>
              <T size={12} color={colors.inkSoft}>{t('The language Lango listens to and corrects.')}</T>
            </View>
          </View>
          <View style={{ marginTop: 12 }}>
            <TargetPicker target={target} variety={variety} onChange={setPractice} />
          </View>
        </View>
        <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconBadge icon="language" color={colors.violet1} bg={colors.vocabSoft} />
            <View style={[{ flex: 1 }, startSpace(14)]}>
              <T w="semibold" size={15}>{t('App language')}</T>
              <T size={12} color={colors.inkSoft}>{t('Menus and tips are shown in this language.')}</T>
            </View>
          </View>
          <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
            <LangSwitch />
          </View>
        </View>
        <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconBadge icon="home" color={colors.good} bg={colors.goodSoft} />
            <View style={[{ flex: 1 }, startSpace(14)]}>
              <T w="semibold" size={15}>{t('Your native language')}</T>
              <T size={12} color={colors.inkSoft}>{t('Explanations, translations and practice sentences use this language.')}</T>
            </View>
          </View>
          <View style={{ marginTop: 12 }}>
            <NativePicker value={profile.native ?? lang} onChange={(l) => patchProfile({ native: l })} />
          </View>
        </View>
        <VoiceSettingRow />
        <SlowVoiceRow />

        <SectionTitle>{t('Your progress')}</SectionTitle>
        <Row icon="trophy" color={colors.gold} bg={colors.goldSoft} title={t('Practice library')} sub={t('Paragraphs you mastered, with your before and after recordings')} onPress={() => router.push('/library')} />
        <Row icon="stats-chart" color={colors.violet1} bg={colors.vocabSoft} title={t('Weekly report')} sub={t('Your last 7 days next to the week before')} onPress={() => router.push('/weekly')} />
        <Row icon="person-circle" color={colors.brand} bg={colors.brandSoft} title={account ? t('Account') : t('Create a free account')} sub={account ? account.email : t('Optional. Keep your progress on all your devices.')} onPress={() => router.push('/account')} />
        <Row icon="notifications" color={colors.brand} bg={colors.brandSoft} title={t('Notifications')} sub={t('Daily and weekly reports, practice reminders, quiet hours')} onPress={() => router.push('/notifications')} />
        <ReminderCard />

        <SectionTitle>{t('More')}</SectionTitle>
        <Row icon="gift" color={colors.good} bg={colors.goodSoft} title={t('Invite a friend')} sub={t('Practice together and keep each other going')} onPress={invite} />
        <Row icon="play-circle" color={colors.violet1} bg={colors.vocabSoft} title={t('Show the welcome tour')} sub={t('See what Lango can do')} onPress={() => router.push('/welcome')} />
        <Row icon="videocam" color={colors.brand} bg={colors.brandSoft} title={t('Watch the 1 minute tour')} sub={t('A short video of everything Lango does')} onPress={() => setTour(true)} />
        <View style={styles.row}>
          <IconBadge icon="pulse" color={coachOnline ? colors.good : colors.inkFaint} bg={coachOnline ? colors.goodSoft : colors.cardMuted} />
          <View style={[{ flex: 1 }, startSpace(14)]}>
            <T w="semibold" size={15}>{t('AI coach')}</T>
            <T size={13} color={colors.inkSoft}>
              {t(health === undefined ? 'Checking connection...' : coachOnline ? 'Online and ready' : hasApi ? 'Offline right now. Quick checks still work.' : 'Not connected in this build. Quick checks still work.')}
            </T>
          </View>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: health === undefined ? colors.gold : coachOnline ? colors.good : colors.inkFaint }} />
        </View>
        <Row icon="shield-checkmark" color={colors.vocab} bg={colors.vocabSoft} title={t('Privacy policy')} sub={t('What Lango sends, and what it never keeps')} onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} />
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

        <SectionTitle>{t('Help us improve')}</SectionTitle>
        <Row icon="chatbox-ellipses" color={colors.brand} bg={colors.brandSoft} title={t('Send feedback')} sub={t('Ideas, problems or praise. We read every message.')} onPress={() => router.push('/feedback')} />

        <View style={{ alignItems: 'center', marginTop: 30, gap: 6 }}>
          <View style={{ backgroundColor: colors.brand, borderRadius: 14, padding: 8 }}><Logo size={30} /></View>
          <T w="semibold" size={14}>Lango AI</T>
          <T size={12} color={colors.inkFaint}>{t('Speak smarter. Learn faster. Version {v}', { v: Constants.expoConfig?.version || '1.0.0' })}</T>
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

function Row({ icon, color, bg, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={title}>
      <IconBadge icon={icon} color={color} bg={bg} />
      <View style={[{ flex: 1 }, startSpace(14)]}>
        <T w="semibold" size={15}>{title}</T>
        <T size={13} color={colors.inkSoft}>{sub}</T>
      </View>
      <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
  name: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink, textAlign: 'center', marginTop: 12, paddingVertical: 4, minWidth: 160 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, padding: 12, marginBottom: 10, ...shadow },
});
