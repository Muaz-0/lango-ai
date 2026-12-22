import { useCallback, useMemo, useState } from 'react';
import { dirIcon, hasArabic, langInText, ltr, startSpace } from '@/lib/i18n';
import Constants from 'expo-constants';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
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
import { commProfile, progressSummary } from '@/lib/profileSummary';
import { board, statusOf } from '@/lib/skills';
import { skillTitle } from '@/lib/skillText';
import { useT } from '@/lib/useT';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';
import { SlowVoiceRow, VoiceSettingRow } from '@/components/Voice';
import { PRIVACY_URL } from '@/lib/consent';
import { Avatar } from '@/components/Avatar';
import { canPickPhoto, pickPhoto } from '@/lib/photo';


export default function Profile() {
  const { account } = useAccount();
  const router = useRouter();
  const { profile, patchProfile, resetAll, sessions, learning } = useStore();
  const [tour, setTour] = useState(false);
  const st = useStats();
  const { t, lang } = useT();
  const { target, variety, setPractice } = usePracticeLanguage();
  const [name, setName] = useState(profile?.name || '');
  // Profile is a tab now, so the coach connection is checked only when asked (no network call on tab open).
  const [health, setHealth] = useState<Health | null | undefined | 'idle'>('idle');
  const comm = useMemo(() => commProfile(sessions), [sessions]);
  // "This week" moves on with the day, since Profile stays mounted as a tab.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow((p) => (new Date(p).toDateString() === new Date().toDateString() ? p : Date.now())); }, []));
  const prog = useMemo(() => progressSummary(sessions, learning, statusOf, now), [sessions, learning, now]);
  const b = useMemo(() => board(learning, target), [learning, target]);

  if (!profile) return null;
  const coachOnline = health !== 'idle' && Boolean(health?.analysis);

  const saveName = () => {
    const n = name.trim().slice(0, 30);
    if (n && n !== profile.name) patchProfile({ name: n });
    else setName(profile.name);
  };

  const invite = async () => {
    const url = shareUrl();
    await shareText(t('I am practicing my spoken {language} with Lango AI. It listens to how you talk and coaches you on grammar, filler words and pronunciation.{url}', { language: langInText(targetName(target)), url: url ? ` ${url}` : '' }));
  };
  const checkCoach = () => { setHealth(undefined); getHealth().then(setHealth); };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <T w="bold" size={27} style={{ lineHeight: 34 }} accessibilityRole="header">{t('Profile')}</T>
        <T size={14} color={colors.inkSoft}>{t('Your communication profile, your progress and your settings, in one place.')}</T>

        {/* 1. Personal information */}
        <Section icon="person" title={t('Personal information')} hint={t('Who you are and what you want to get better at.')} />
        <Card style={{ alignItems: 'center', paddingVertical: 22 }}>
          <Avatar name={profile.name} photo={profile.photo} size={80} />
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
          <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{account ? account.email : t('No account. Your history stays on this device.')}</T>
        </Card>
        <Label text={t('Communication goal')} sub={t('Lango picks ideas and corrections for this kind of conversation.')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CONTEXTS.map((c) => (
            <Chip key={c.key} label={t(c.label)} icon={c.icon as any} active={profile.goal === c.key} onPress={() => patchProfile({ goal: c.key })} />
          ))}
        </View>
        <Box icon="mic" color={colors.brand} bg={colors.brandSoft} title={t('Language to practice')} sub={t('The language Lango listens to and corrects.')}>
          <TargetPicker target={target} variety={variety} onChange={setPractice} />
        </Box>
        <Box icon="home" color={colors.good} bg={colors.goodSoft} title={t('Your native language')} sub={t('Explanations, translations and practice sentences use this language.')}>
          <NativePicker value={profile.native ?? lang} onChange={(l) => patchProfile({ native: l })} />
        </Box>

        {/* 2. My voice profile */}
        <Section icon="finger-print" title={t('My voice profile')} hint={t('What Lango knows about your voice, and what it does not.')} />
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={[styles.badge, { backgroundColor: colors.cardMuted }]}><T w="semibold" size={12} color={colors.inkSoft}>{t('Voice recognition: off')}</T></View>
          </View>
          <T size={14} style={{ marginTop: 10 }}>{t('Lango does not create a voiceprint of you. It knows a recording is yours because you made it in your own app.')}</T>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 8 }}>{t('In a recording with other people, Lango coaches everything it hears. Telling your voice apart from others needs a voice recognition service that Lango does not use yet. You will be asked before it is ever turned on.')}</T>
          <View style={styles.fact}>
            <Ionicons name="phone-portrait-outline" size={16} color={colors.inkSoft} />
            <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('Your recordings are kept on this device so you can listen again. Delete one session with a long press in Records, or everything with Erase my data below.')}</T>
          </View>
        </Card>
        <Row icon="sparkles" color={colors.brand} bg={colors.brandSoft} title={t(profile.santa ? 'Talk with Santa again' : 'Meet Santa')} sub={t(profile.santa ? 'Update your goals and challenges in a short voice conversation.' : 'You skipped this. A short voice conversation that sets up your goals and challenges.')} onPress={() => router.push('/santa')} />

        {/* 3. Communication profile */}
        <Section icon="analytics" title={t('Communication profile')} hint={t('Built from your own recordings. It grows with every session.')} />
        {profile.santa ? (
          <Card style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="sparkles" size={16} color={colors.brand} />
              <T w="semibold" size={14} style={{ flex: 1 }}>{t('What Santa learned about you')}</T>
            </View>
            {profile.santa.goals.length ? <T size={14} style={{ marginTop: 6 }}>{t('Goals')}: {profile.santa.goals.join(', ')}</T> : null}
            {profile.santa.challenges.length ? <T size={14} style={{ marginTop: 4 }}>{t('Challenges')}: {profile.santa.challenges.join(', ')}</T> : null}
            {profile.santa.noticed.map((x, i) => <T key={i} size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>• {x}</T>)}
            {profile.santa.level ? (
              <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line }}>
                <T w="semibold" size={14}>
                  {profile.santa.level.cefr
                    ? t('First level estimate: {level}', { level: profile.santa.level.cefr })
                    : profile.santa.level.native ? t('Native speaker: no level, we look at how you communicate') : t('Not enough speech yet for a level estimate')}
                </T>
                {profile.santa.level.cefr ? (
                  <T size={12} color={colors.inkSoft} style={{ marginTop: 2 }}>
                    {t(profile.santa.level.confidence === 'high' ? 'Confidence: high' : profile.santa.level.confidence === 'medium' ? 'Confidence: medium' : 'Confidence: low')}
                    {' · '}{t('From {n} words in your chat with Santa. A first impression, not an exam.', { n: profile.santa.level.words })}
                  </T>
                ) : null}
                {profile.santa.level.why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{profile.santa.level.why}</T> : null}
                {profile.santa.pace ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('Speaking pace with Santa: {n} words per minute, pauses included', { n: profile.santa.pace })}</T> : null}
              </View>
            ) : null}
            <T size={12} color={colors.inkFaint} style={{ marginTop: 6 }}>{t('From your conversation with Santa. It is what you told him, not a test score.')}</T>
          </Card>
        ) : null}
        {comm.voiceSessions === 0 && !b.total ? (
          <Card muted><T size={14} color={colors.inkSoft}>{t('Record your first session and your communication profile starts here.')}</T></Card>
        ) : (
          <Card>
            <Metric icon="checkmark-circle" color={colors.good} title={t('Strengths')} value={comm.strengths.length ? undefined : t('Not enough data yet')} explain={t('What the coach said you did well in your recent sessions.')}>
              {comm.strengths.map((x, i) => <T key={i} size={14} style={{ marginTop: 2 }}>• {x}</T>)}
            </Metric>
            <Metric icon="alert-circle" color={colors.grammar} title={t('Areas to improve')} value={b.top.length ? undefined : t('Not enough data yet')} explain={t('The mistakes that come back most often in your recordings.')}>
              {b.top.slice(0, 3).map((k) => <T key={k.id} size={14} style={{ marginTop: 2 }} content>• {skillTitle(k)}</T>)}
            </Metric>
            <Metric icon="speedometer" color={colors.violet1} title={t('Speaking pace')} value={comm.pace != null ? t('{n} words per minute', { n: comm.pace }) : t('Not enough data yet')} explain={t('How many words you say in a minute, from recordings of 10 seconds or more.')} />
            <Metric icon="pulse" color={colors.filler} title={t('Fluency')} value={comm.fillersPer100 != null ? t('{n} filler words per 100 words', { n: comm.fillersPer100 }) : t('Not enough data yet')} explain={t('Words like "um" and "you know". Fewer usually sounds more confident.')} />
            <Metric icon="volume-high" color={colors.pron} title={t('Pronunciation')} value={t('Not measured')} explain={t('Lango works from a transcript of what you said, which cannot show exactly how you sound. It does not score your accent.')} />
            <Metric icon="compass" color={colors.brand} title={t('Coaching priority')} value={b.next ? undefined : t('Not enough data yet')} explain={t('What Lango suggests you practice next.')} last>
              {b.next ? <T w="bold" size={15} style={{ marginTop: 4 }} content>{skillTitle(b.next)}</T> : null}
            </Metric>
          </Card>
        )}

        {/* 4. My progress */}
        <Section icon="trending-up" title={t('My progress')} hint={t('Counted from what you really did. Nothing is estimated.')} />
        <Card>
          <View style={styles.grid}>
            <Stat value={`${prog.sessions}`} label={t('Sessions')} />
            <Stat value={prog.speakingSec >= 60 ? t('{n} min', { n: Math.round(prog.speakingSec / 60) }) : `${prog.speakingSec}s`} label={t('Speaking time')} />
            <Stat value={`${st.streak}`} label={t('Day streak')} />
          </View>
          <View style={[styles.grid, { marginTop: 14 }]}>
            <Stat value={`${prog.activeDays7}/7`} label={t('Active days this week')} />
            <Stat value={`${prog.mastered}`} label={t('Mistakes mastered')} />
            <Stat value={`${prog.improving}`} label={t('Improving')} />
          </View>
          <T size={12} color={colors.inkSoft} style={{ marginTop: 14 }}>
            {prog.practiceTotal ? t('Practice answers: {right} right out of {total}.', { right: prog.practiceRight, total: prog.practiceTotal }) : t('No practice answers yet.')}
            {st.improvement != null ? ` ${t('Your average score has changed by {d} since your first session.', { d: st.improvement > 0 ? `+${st.improvement}` : st.improvement })}` : ''}
          </T>
        </Card>
        <Row icon="stats-chart" color={colors.violet1} bg={colors.vocabSoft} title={t('Weekly report')} sub={t('Your last 7 days next to the week before')} onPress={() => router.push('/weekly')} />
        <Row icon="ribbon" color={colors.gold} bg={colors.goldSoft} title={t('Learning records')} sub={t('Everything you practiced, and how you sounded before and after')} onPress={() => router.push('/records')} />
        <Row icon="trophy" color={colors.gold} bg={colors.goldSoft} title={t('Practice library')} sub={t('Paragraphs you mastered, with your before and after recordings')} onPress={() => router.push('/library')} />

        {/* 5. Learning preferences */}
        <Section icon="options" title={t('Learning preferences')} hint={t('How Lango coaches you and when it reminds you.')} />
        <VoiceSettingRow />
        <SlowVoiceRow />
        <Row icon="notifications" color={colors.brand} bg={colors.brandSoft} title={t('Notifications and weekly reports')} sub={t('Daily and weekly reports, practice reminders, quiet hours')} onPress={() => router.push('/notifications')} />
        <ReminderCard />
        {TEXT_NUMBER ? (
          <Pressable onPress={() => { tap(); openTextCoach(); }} style={[styles.row, { borderWidth: 1.5, borderColor: colors.brandSoft }]}>
            <IconBadge icon="chatbubbles" color={colors.brand} bg={colors.brandSoft} />
            <View style={[{ flex: 1 }, startSpace(14)]}>
              <T w="semibold" size={15}>{t('Coach me over iMessage')}</T>
              <T size={13} color={colors.inkSoft}>{t('Text {number} any sentence to get it corrected. On iPhone, send a voice note and get a spoken reply.', { number: ltr(prettyNumber()) })}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
          </Pressable>
        ) : null}

        {/* 6. App guide */}
        <Section icon="help-circle" title={t('App guide')} hint={t('How Lango works, in one line each.')} />
        <Card>
          <Guide icon="mic" title={t('Recording')} text={t('Tap the mic on Home and speak naturally. Tap stop when you are done.')} />
          <Guide icon="sparkles" title={t('Analysis')} text={t('Lango writes down what you said, then shows one thing you did well and the most important thing to improve.')} />
          <Guide icon="barbell" title={t('Practice')} text={t('Your own mistakes become short exercises. Say the better version and Lango checks it.')} />
          <Guide icon="albums" title={t('Records')} text={t('Every session with its recording, transcript and corrections, so you can go back to any mistake.')} />
          <Guide icon="trending-up" title={t('Progress')} text={t('A mistake counts as mastered only after you get it right several times, on different days.')} last />
        </Card>
        <Row icon="book" color={colors.brand} bg={colors.brandSoft} title={t('How Lango works')} sub={t('Live Coach, weekly report, lessons and growth, in four short pages.')} onPress={() => router.push('/intro')} />
        <Row icon="videocam" color={colors.violet1} bg={colors.vocabSoft} title={t('Watch the 1 minute tour')} sub={t('A short video of everything Lango does')} onPress={() => setTour(true)} />

        {/* 7. Privacy and settings */}
        <Section icon="shield-checkmark" title={t('Privacy and settings')} hint={t('Your microphone, your data and your account.')} />
        <View style={styles.row}>
          <IconBadge icon="mic-off" color={colors.inkSoft} bg={colors.cardMuted} />
          <View style={[{ flex: 1 }, startSpace(14)]}>
            <T w="semibold" size={15}>{t('Microphone')}</T>
            <T size={13} color={colors.inkSoft}>{t('The mic is on only while the button shows stop. Recordings are used only to create your feedback and are not kept on our servers.')}</T>
          </View>
        </View>
        <Box icon="language" color={colors.violet1} bg={colors.vocabSoft} title={t('App language')} sub={t('Menus and tips are shown in this language.')}>
          <View style={{ alignItems: 'flex-start' }}><LangSwitch /></View>
        </Box>
        <Row icon="person-circle" color={colors.brand} bg={colors.brandSoft} title={account ? t('Account') : t('Create a free account')} sub={account ? account.email : t('Optional. Keep your progress on all your devices.')} onPress={() => router.push('/account')} />
        <Pressable onPress={() => { tap(); checkCoach(); }} style={styles.row} accessibilityRole="button" accessibilityLabel={t('AI coach')}>
          <IconBadge icon="pulse" color={coachOnline ? colors.good : colors.inkFaint} bg={coachOnline ? colors.goodSoft : colors.cardMuted} />
          <View style={[{ flex: 1 }, startSpace(14)]}>
            <T w="semibold" size={15}>{t('AI coach')}</T>
            <T size={13} color={colors.inkSoft}>
              {t(health === 'idle' ? 'Tap to check the connection' : health === undefined ? 'Checking connection...' : coachOnline ? 'Online and ready' : hasApi ? 'Offline right now. Quick checks still work.' : 'Not connected in this build. Quick checks still work.')}
            </T>
          </View>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: health === 'idle' ? colors.line : health === undefined ? colors.gold : coachOnline ? colors.good : colors.inkFaint }} />
        </Pressable>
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
        <Row icon="gift" color={colors.good} bg={colors.goodSoft} title={t('Invite a friend')} sub={t('Practice together and keep each other going')} onPress={invite} />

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

function Section({ icon, title, hint }: { icon: keyof typeof Ionicons.glyphMap; title: string; hint: string }) {
  return (
    <View style={{ marginTop: 30, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={icon} size={18} color={colors.brand} />
        <T w="bold" size={19} accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
      </View>
      <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{hint}</T>
    </View>
  );
}

function Label({ text, sub }: { text: string; sub: string }) {
  return (
    <View style={{ marginTop: 16, marginBottom: 8 }}>
      <T w="semibold" size={15}>{text}</T>
      <T size={12} color={colors.inkSoft}>{sub}</T>
    </View>
  );
}

function Box({ icon, color, bg, title, sub, children }: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', marginTop: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconBadge icon={icon} color={color} bg={bg} />
        <View style={[{ flex: 1 }, startSpace(14)]}>
          <T w="semibold" size={15}>{title}</T>
          <T size={12} color={colors.inkSoft}>{sub}</T>
        </View>
      </View>
      <View style={{ marginTop: 12 }}>{children}</View>
    </View>
  );
}

function Metric({ icon, color, title, value, explain, children, last }: { icon: keyof typeof Ionicons.glyphMap; color: string; title: string; value?: string; explain: string; children?: React.ReactNode; last?: boolean }) {
  return (
    <View style={[styles.metric, last && { borderBottomWidth: 0, paddingBottom: 0 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={icon} size={16} color={color} />
        <T w="semibold" size={14} style={{ flex: 1 }}>{title}</T>
      </View>
      {value ? <T w="bold" size={15} style={{ marginTop: 4 }}>{value}</T> : null}
      {children}
      <T size={12} color={colors.inkFaint} style={{ marginTop: 4 }}>{explain}</T>
    </View>
  );
}

function Guide({ icon, title, text, last }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string; last?: boolean }) {
  return (
    <View style={[{ flexDirection: 'row', gap: 12 }, !last && { marginBottom: 14 }]}>
      <View style={styles.guideIcon}><Ionicons name={icon} size={16} color={colors.brand} /></View>
      <View style={{ flex: 1 }}>
        <T w="semibold" size={14}>{title}</T>
        <T size={13} color={colors.inkSoft}>{text}</T>
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T w="bold" size={22} style={{ lineHeight: 28 }}>{value}</T>
      <T size={12} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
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
  page: { padding: 20, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  fact: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, backgroundColor: colors.cardMuted, borderRadius: radius.sm, padding: 10 },
  metric: { paddingBottom: 12, marginBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  grid: { flexDirection: 'row' },
  guideIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink, textAlign: 'center', marginTop: 12, paddingVertical: 4, minWidth: 160 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, padding: 12, marginBottom: 10, ...shadow },
});
