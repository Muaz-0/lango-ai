import { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Card, Chip, IconBadge, Logo, Screen, SectionTitle, T, tap } from '@/components/ui';
import { getHealth, Health, hasApi } from '@/lib/api';
import { confirm, shareText, shareUrl } from '@/lib/share';
import { useStats, useStore } from '@/lib/store';
import { colors, CONTEXTS, fonts, radius, shadow } from '@/lib/theme';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';
import { VoiceSettingRow } from '@/components/Voice';
import { PRIVACY_URL } from '@/lib/consent';


export default function Profile() {
  const router = useRouter();
  const { profile, saveProfile, resetAll } = useStore();
  const st = useStats();
  const [name, setName] = useState(profile?.name || '');
  const [health, setHealth] = useState<Health | null | undefined>(undefined);

  useEffect(() => { getHealth().then(setHealth); }, []);

  if (!profile) return null;
  const initial = (profile.name || 'L').trim().charAt(0).toUpperCase();
  const coachOnline = Boolean(health?.analysis);

  const saveName = () => {
    const n = name.trim().slice(0, 30);
    if (n && n !== profile.name) saveProfile({ ...profile, name: n });
    else setName(profile.name);
  };

  const invite = async () => {
    const url = shareUrl();
    await shareText(`I am practicing my spoken English with Lango AI. It listens to how you talk and coaches you on grammar, filler words and pronunciation.${url ? ` ${url}` : ''}`);
  };


  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <T w="bold" size={27} style={{ lineHeight: 34 }}>Profile</T>

        <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
          <View style={styles.avatar}><T w="bold" size={34} color={colors.white} style={{ lineHeight: 42 }}>{initial}</T></View>
          <TextInput
            value={name}
            onChangeText={setName}
            onBlur={saveName}
            onSubmitEditing={saveName}
            style={styles.name}
            maxLength={30}
            accessibilityLabel="Your name"
            returnKeyType="done"
          />
          <T size={12} color={colors.inkFaint}>Tap your name to edit</T>
          <View style={{ flexDirection: 'row', marginTop: 18, alignSelf: 'stretch' }}>
            <Stat value={`${st.streak}`} label="Day streak" />
            <Stat value={`${st.all.sessions}`} label="Sessions" />
            <Stat value={st.all.avg ? `${st.all.avg}` : '-'} label="Avg score" />
          </View>
        </Card>

        <SectionTitle>Practice goal</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CONTEXTS.map((c) => (
            <Chip key={c.key} label={c.label} icon={c.icon as any} active={profile.goal === c.key} onPress={() => saveProfile({ ...profile, goal: c.key })} />
          ))}
        </View>

        {TEXT_NUMBER ? (
          <>
            <SectionTitle>Text your coach</SectionTitle>
            <Pressable onPress={() => { tap(); openTextCoach(); }} style={[styles.row, { borderWidth: 1.5, borderColor: colors.brandSoft }]}>
              <IconBadge icon="chatbubbles" color={colors.brand} bg={colors.brandSoft} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <T w="semibold" size={15}>Coach me over iMessage</T>
                <T size={13} color={colors.inkSoft}>Text {prettyNumber()} any sentence to get it corrected. On iPhone, send a voice note and get a spoken reply.</T>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.inkFaint} />
            </Pressable>
          </>
        ) : null}

        <SectionTitle>Settings</SectionTitle>
        <VoiceSettingRow />

        <SectionTitle>More</SectionTitle>
        <Row icon="gift" color={colors.good} bg={colors.goodSoft} title="Invite a friend" sub="Practice together and keep each other going" onPress={invite} />
        <Row icon="play-circle" color={colors.violet1} bg={colors.vocabSoft} title="Show the welcome tour" sub="See what Lango can do" onPress={() => router.push('/welcome')} />
        <View style={styles.row}>
          <IconBadge icon="pulse" color={coachOnline ? colors.good : colors.inkFaint} bg={coachOnline ? colors.goodSoft : colors.cardMuted} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <T w="semibold" size={15}>AI coach</T>
            <T size={13} color={colors.inkSoft}>
              {health === undefined ? 'Checking connection...' : coachOnline ? 'Online and ready' : hasApi ? 'Offline right now. Quick checks still work.' : 'Not connected in this build. Quick checks still work.'}
            </T>
          </View>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: health === undefined ? colors.gold : coachOnline ? colors.good : colors.inkFaint }} />
        </View>
        <Row icon="shield-checkmark" color={colors.vocab} bg={colors.vocabSoft} title="Privacy policy" sub="What Lango sends, and what it never keeps" onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} />
        <Row
          icon="trash"
          color={colors.grammar}
          bg={colors.grammarSoft}
          title="Erase my data"
          sub="Delete your profile and all sessions on this device"
          onPress={async () => {
            if (await confirm('Erase everything?', 'This deletes your profile and every session on this device. It cannot be undone.', 'Erase')) {
              await resetAll();
              router.replace('/welcome');
            }
          }}
        />

        <SectionTitle>Help us improve</SectionTitle>
        <Row icon="chatbox-ellipses" color={colors.brand} bg={colors.brandSoft} title="Send feedback" sub="Ideas, problems or praise. We read every message." onPress={() => router.push('/feedback')} />

        <View style={{ alignItems: 'center', marginTop: 30, gap: 6 }}>
          <View style={{ backgroundColor: colors.brand, borderRadius: 14, padding: 8 }}><Logo size={30} /></View>
          <T w="semibold" size={14}>Lango AI</T>
          <T size={12} color={colors.inkFaint}>Speak smarter. Learn faster. Version {Constants.expoConfig?.version || '1.0.0'}</T>
        </View>
      </ScrollView>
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
      <View style={{ flex: 1, marginLeft: 14 }}>
        <T w="semibold" size={15}>{title}</T>
        <T size={13} color={colors.inkSoft}>{sub}</T>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 78, height: 78, borderRadius: 39, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink, textAlign: 'center', marginTop: 12, paddingVertical: 4, minWidth: 160 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, padding: 12, marginBottom: 10, ...shadow },
});
