// "Privacy and voice" on Profile: voice recognition and its real state, the documents and what was accepted,
// how recording works, and the ways to delete data. Self-contained: mount it with <PrivacyControls />.
//
// Every state shown here is read from what is stored. Voice recognition is "off" or "agreed, not set up yet":
// there is no voiceprint in this version, and nothing here pretends otherwise. Deleting says only what Lango
// really deletes: this device and Lango's own account store, never the AI services.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Card, T, tap } from '@/components/ui';
import { DocumentLink, FactList, RECORDING_FACTS } from '@/components/ConsentHost';
import { VOICE_ACCENT, VoiceprintAgreement } from '@/components/VoiceSetup';
import { deleteAccount, signOut, useAccount } from '@/lib/account';
import { FriendlyError } from '@/lib/api';
import { hasDocuments, hasRecordingConsent, voiceprintAgreed, withdrawVoiceprint } from '@/lib/consentState';
import { unregisterPush } from '@/lib/notifications';
import { confirm } from '@/lib/share';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

export function PrivacyControls() {
  const { t, lang } = useT();
  const router = useRouter();
  const { account } = useAccount();
  const { profile, sessions, patchProfile, removeAllRecordings, resetAll } = useStore();
  const [agreement, setAgreement] = useState(false);
  const [facts, setFacts] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;

  const day = (at: number) => new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : lang, { year: 'numeric', month: 'long', day: 'numeric' });
  const agreed = voiceprintAgreed(profile);
  const vp = profile.voiceprint;
  const withRecording = sessions.filter((s) => s.audio).length;

  const withdraw = async () => {
    if (!vp || !(await confirm('Withdraw your agreement?', 'Voice recognition goes back to off. No voiceprint was created, so there is none to delete. Recording and coaching stay as they are.', 'Withdraw'))) return;
    patchProfile({ voiceprint: withdrawVoiceprint(vp, Date.now()) });
    setNote({ text: 'Your agreement to voice recognition is withdrawn. There was no voiceprint to delete.' });
  };
  const dropRecordings = async () => {
    if (!(await confirm('Delete all recordings?', 'Every recording on this device is deleted, including your practice answers and library recordings. Transcripts, feedback and progress stay. This cannot be undone.'))) return;
    await removeAllRecordings();
    setNote({ text: 'All recordings on this device were deleted. Your transcripts and feedback are still here.' });
  };
  const dropSanta = async () => {
    if (!(await confirm('Delete what Santa learned?', 'The goals, challenges and first level estimate from your conversation with Santa are deleted. Your sessions stay.'))) return;
    patchProfile({ santa: null });
    setNote({ text: 'What Santa learned about you was deleted.' });
  };
  const dropAccount = async () => {
    if (!(await confirm('Delete your account?', 'This deletes your account and the copy of your history stored with it. This device keeps its own history. This cannot be undone.', 'Delete account'))) return;
    setBusy(true);
    try {
      await deleteAccount();
      setNote({ text: 'Your account was deleted. Your history is still on this device.' });
    } catch (e) {
      setNote({ text: e instanceof FriendlyError ? e.message : 'Could not delete the account. Check your connection and try again.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  const dropEverything = async () => {
    const message = account
      ? 'This deletes your account and its stored copy, then your profile, every session, every recording and your agreements on this device. It cannot be undone.'
      : 'This deletes your profile, every session, every recording and your agreements on this device. It cannot be undone.';
    if (!(await confirm('Delete everything?', message, 'Delete everything'))) return;
    setBusy(true);
    try {
      // The account goes first. If the server cannot be reached nothing is erased, so the two copies never disagree.
      if (account) await deleteAccount();
      else await signOut();
    } catch (e) {
      setBusy(false);
      setNote({ text: e instanceof FriendlyError ? e.message : 'Could not delete the account, so nothing was erased. Check your connection and try again.', bad: true });
      return;
    }
    await unregisterPush().catch(() => {});
    await resetAll();
    router.replace('/welcome');
  };

  return (
    <View>
      <View style={{ marginTop: 30, marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="lock-closed" size={18} color={colors.brand} />
          <T w="bold" size={19} accessibilityRole="header" style={{ flexShrink: 1 }}>{t('Privacy and voice')}</T>
        </View>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('What you agreed to, how recording works, and how to delete your data.')}</T>
      </View>

      {/* Voice recognition: the true state, never a made-up profile. */}
      <Card style={styles.block}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Ionicons name="finger-print" size={18} color={VOICE_ACCENT} />
          <T w="semibold" size={15} style={{ flexShrink: 1 }}>{t('Voice recognition')}</T>
          <View style={[styles.chip, { backgroundColor: agreed ? colors.goldSoft : colors.cardMuted }]}>
            <T w="semibold" size={12} color={agreed ? '#8A6400' : colors.inkSoft}>{t(agreed ? 'Agreed, not set up yet' : 'Off')}</T>
          </View>
        </View>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 8, lineHeight: 19 }}>
          {agreed && vp
            ? t('You agreed on {date} (version {v}). Voice recognition is still being prepared: no voice sample was recorded and no voiceprint exists. Lango will ask you before it records one.', { date: day(vp.consentAt), v: vp.policyVersion })
            : vp?.status === 'withdrawn' && vp.withdrawnAt
              ? t('You withdrew your agreement on {date}. No voiceprint exists. Lango coaches everything it hears in a recording.', { date: day(vp.withdrawnAt) })
              : t('Lango has no voiceprint of you and coaches everything it hears in a recording. Voice recognition is optional and needs its own agreement.')}
        </T>
        <View style={styles.actions}>
          <Action label={t(agreed ? 'See where it stands' : 'Read the agreement')} icon={agreed ? 'hourglass' : 'document-text'} onPress={() => setAgreement(true)} />
          {agreed ? <Action label={t('Withdraw agreement')} icon="close-circle" danger onPress={withdraw} /> : null}
        </View>
      </Card>

      {/* The documents and what was accepted, with the version and the day. */}
      <Card style={styles.block}>
        <T w="semibold" size={15}>{t('Terms and privacy')}</T>
        <View style={{ gap: 8, marginTop: 10 }}>
          <DocumentLink doc="terms" />
          <DocumentLink doc="privacy" />
        </View>
        <Fact ok={hasDocuments(profile)} text={hasDocuments(profile) && profile.legal
          ? t('You accepted the Terms of Service and the Privacy Policy, version {v}, on {date}.', { v: profile.legal.version, date: day(profile.legal.at) })
          : profile.legal
            ? t('You accepted an earlier version ({v}). Lango asks you to accept the current one before your next recording.', { v: profile.legal.version })
            : t('Not accepted yet. Lango asks before your first recording.')} />
        <Fact ok={hasRecordingConsent(profile)} text={hasRecordingConsent(profile) && profile.aiConsent
          ? t('You allowed recording and AI processing on {date}.', { date: day(profile.aiConsent) })
          : t('Recording and AI processing: not allowed yet. Lango asks before your first recording.')} />
        <Pressable onPress={() => { tap(); setFacts((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: facts }} style={styles.more}>
          <T w="semibold" size={14} color={colors.brand} style={{ flex: 1 }}>{t('How recording and AI processing work')}</T>
          <Ionicons name={facts ? 'chevron-up' : 'chevron-down'} size={18} color={colors.brand} />
        </Pressable>
        {facts ? <View style={{ marginTop: 10 }}><FactList facts={RECORDING_FACTS} /></View> : null}
      </Card>

      {/* Deleting. Each action says exactly what goes. */}
      <Card style={styles.block}>
        <T w="semibold" size={15}>{t('Delete your data')}</T>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 19 }}>{t('To delete one recording or one session with its transcript, open the session in Records and use the buttons at the bottom of the page.')}</T>
        <View style={{ marginTop: 6 }}>
          <Delete title={t('Delete all recordings')} sub={t(withRecording ? 'Keeps your transcripts, feedback and progress' : 'No session recordings on this device right now')} icon="mic-off" onPress={dropRecordings} disabled={busy} />
          {profile.santa ? <Delete title={t('Delete what Santa learned')} sub={t('Goals, challenges and the first level estimate')} icon="sparkles" onPress={dropSanta} disabled={busy} /> : null}
          {agreed ? <Delete title={t('Withdraw voice recognition')} sub={t('No voiceprint exists, so there is none to delete')} icon="finger-print" onPress={withdraw} disabled={busy} /> : null}
          {account ? <Delete title={t('Delete account')} sub={t('Removes the copy stored with {email}. This device keeps its history.', { email: account.email })} icon="person-remove" onPress={dropAccount} disabled={busy} /> : null}
          <Delete title={t('Delete everything')} sub={t(account ? 'Your account, profile, sessions, recordings and agreements' : 'Your profile, sessions, recordings and agreements on this device')} icon="trash" onPress={dropEverything} disabled={busy} last />
        </View>
        {note ? <T w="semibold" size={13} color={note.bad ? colors.grammar : colors.good} style={{ marginTop: 10 }} accessibilityLiveRegion="polite">{t(note.text)}</T> : null}
        <View style={styles.outside}>
          <Ionicons name="information-circle" size={16} color={colors.inkSoft} style={{ marginTop: 1 }} />
          <T size={12} color={colors.inkSoft} style={{ flex: 1, lineHeight: 18 }}>{t('Deleting here removes data from this device and from your Lango account. Recordings and text that were sent to Groq, Nebius or Shelled AI for processing are handled under their own policies. Lango cannot delete them there or confirm that they were deleted.')}</T>
        </View>
      </Card>
      <VoiceprintAgreement visible={agreement} onClose={() => setAgreement(false)} />
    </View>
  );
}

function Action({ label, icon, onPress, danger }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; danger?: boolean }) {
  const color = danger ? colors.grammar : colors.brand;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.action, { backgroundColor: danger ? colors.grammarSoft : colors.brandSoft, opacity: pressed ? 0.8 : 1 }]}>
      <Ionicons name={icon} size={15} color={color} />
      <T w="semibold" size={13} color={color} style={{ flexShrink: 1 }}>{label}</T>
    </Pressable>
  );
}

function Fact({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
      <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={ok ? colors.good : colors.inkFaint} style={{ marginTop: 1 }} />
      <T size={13} color={colors.inkSoft} style={{ flex: 1, lineHeight: 19 }}>{text}</T>
    </View>
  );
}

function Delete({ title, sub, icon, onPress, disabled, last }: { title: string; sub: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; disabled?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.del, last && { borderBottomWidth: 0 }, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <View style={styles.delIcon}><Ionicons name={icon} size={16} color={colors.grammar} /></View>
      <View style={{ flex: 1 }}>
        <T w="semibold" size={14} color={colors.grammar}>{title}</T>
        <T size={12} color={colors.inkSoft}>{sub}</T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 10 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 9, minHeight: 40, maxWidth: '100%' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingVertical: 8, minHeight: 44 },
  del: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  delIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.grammarSoft, alignItems: 'center', justifyContent: 'center' },
  outside: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, backgroundColor: colors.cardMuted, borderRadius: radius.sm, padding: 10 },
});
