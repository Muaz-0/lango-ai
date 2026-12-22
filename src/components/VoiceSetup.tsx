// Voice recognition: the optional page that explains it, and its own separate agreement.
//
// The voice recognition engine has not been chosen, so nothing here records a voice sample or makes a
// voiceprint. Agreeing stores the agreement only (profile.voiceprint, status "waiting") and says so plainly.
// Saying "Not now" stores nothing about voice recognition, and no voice profile is ever made up.
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, T } from '@/components/ui';
import { FactList } from '@/components/ConsentHost';
import { acceptVoiceprint, voiceprintAgreed } from '@/lib/consentState';
import { useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export const VOICE_ACCENT = colors.violet2;

const BENEFITS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'person', text: 'In a conversation with other people, your feedback stays on what you said.' },
  { icon: 'people', text: 'Other people in a recording are not coached as if they were you.' },
];
const NOTES: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'finger-print', text: 'A voiceprint is biometric data. Lango asks for a separate agreement before it creates one.' },
  { icon: 'hand-left', text: 'It is optional. Recording and coaching work the same without it.' },
  { icon: 'settings', text: 'You can turn it on later, or withdraw, in Profile.' },
];

/** The words of the optional page: what voice recognition is for, and what it means for privacy. */
export function VoiceIntro({ titleSize = 28 }: { titleSize?: number }) {
  const { t } = useT();
  const { profile } = useStore();
  const agreed = voiceprintAgreed(profile);
  return (
    <View style={{ alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <View style={[styles.label, { backgroundColor: VOICE_ACCENT }]}>
          <Ionicons name="finger-print" size={13} color={colors.white} />
          <T w="semibold" size={12} color={colors.white}>{t('Voice recognition')}</T>
        </View>
        <View style={[styles.label, { backgroundColor: 'rgba(28,32,51,0.08)' }]}>
          <T w="semibold" size={12} color={colors.ink}>{t('Optional')}</T>
        </View>
      </View>
      <T w="extrabold" size={titleSize} style={{ lineHeight: Math.round(titleSize * 1.2), marginTop: 10 }} accessibilityRole="header">{t('Let Lango recognize your voice.')}</T>
      <T size={15} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 22 }}>{t('Create your personal voice profile so Lango can identify your voice in future conversations and keep your communication feedback focused on you.')}</T>

      <View style={[styles.box, { backgroundColor: colors.goldSoft, flexDirection: 'row', gap: 8, alignItems: 'flex-start' }]}>
        <Ionicons name={agreed ? 'checkmark-circle' : 'information-circle'} size={16} color="#8A6400" style={{ marginTop: 1 }} />
        <T size={13} color={colors.ink} style={{ flex: 1, lineHeight: 19 }}>
          {t(agreed
            ? 'You agreed to voice recognition. It is still being prepared: no voice sample was recorded and no voiceprint exists.'
            : 'Voice recognition is still being prepared. Setting it up today saves your agreement only. Nothing is recorded for it yet.')}
        </T>
      </View>
      <View style={styles.box}>
        <T w="semibold" size={13} color={VOICE_ACCENT}>{t('What it is for')}</T>
        {BENEFITS.map((b) => <Line key={b.text} icon={b.icon} color={VOICE_ACCENT} text={t(b.text)} />)}
      </View>
      <View style={styles.box}>
        <T w="semibold" size={13} color={colors.ink}>{t('Your privacy')}</T>
        {NOTES.map((b) => <Line key={b.text} icon={b.icon} color={colors.inkSoft} text={t(b.text)} />)}
      </View>
    </View>
  );
}

function Line({ icon, color, text }: { icon: keyof typeof Ionicons.glyphMap; color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 8 }}>
      <Ionicons name={icon} size={15} color={color} style={{ marginTop: 2 }} />
      <T size={13} color={colors.ink} style={{ flex: 1, lineHeight: 19 }}>{text}</T>
    </View>
  );
}

/** The five things the person agrees to. Written for what is true today: no engine is chosen and no voiceprint exists. */
export const VOICEPRINT_TERMS: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
  { icon: 'finger-print', title: 'It creates biometric data', text: 'A voiceprint is a biometric representation of your voice: numbers computed from how you sound. Many laws treat it as sensitive personal data.' },
  { icon: 'people', title: 'What it is used for', text: 'Only to recognize your voice in the conversations you choose to record, so that your feedback is about what you said. It is not used for advertising and not to identify other people.' },
  { icon: 'hardware-chip', title: 'Where it is processed', text: 'The voice recognition engine has not been chosen yet. Depending on it, your voiceprint is made on this device or by an outside service. Lango will tell you which one, and ask you again, before it records any voice sample.' },
  { icon: 'hand-left', title: 'You can say no', text: 'Voice recognition is optional. If you decline, recording, coaching and practice work exactly as they do now.' },
  { icon: 'trash', title: 'You can withdraw and delete', text: 'You can withdraw this agreement at any time in Profile under Privacy and voice. If a voiceprint has been created by then, you can delete it there too. Today there is none.' },
];

/**
 * The voiceprint agreement, on its own: never part of the Terms or the recording step, and never agreed in advance.
 * After "I agree" it says truthfully where things stand. `onClose(agreed)` tells the caller what happened.
 */
export function VoiceprintAgreement({ visible, onClose }: { visible: boolean; onClose: (agreed: boolean) => void }) {
  const { t, rtl } = useT();
  const { profile, patchProfile } = useStore();
  // Read from what is stored, so the card can only say "saved" when the agreement really is. Someone who already
  // agreed sees where things stand, not the question again.
  const saved = voiceprintAgreed(profile);
  const agree = () => { if (profile) patchProfile({ voiceprint: acceptVoiceprint(Date.now()) }); };
  const close = () => onClose(saved);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t(saved ? 'Done' : 'No thanks')} />
        <View style={[styles.card, { direction: rtl ? 'rtl' : 'ltr' }]} accessibilityViewIsModal>
          <View style={styles.head}>
            <View style={[styles.icon, { backgroundColor: saved ? colors.gold : VOICE_ACCENT }]}><Ionicons name={saved ? 'hourglass' : 'finger-print'} size={20} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T w="bold" size={17} style={{ lineHeight: 22 }} accessibilityRole="header">{t(saved ? 'Voice recognition is being prepared' : 'Voice recognition agreement')}</T>
              <T w="semibold" size={12} color={saved ? '#8A6400' : VOICE_ACCENT}>{t(saved ? 'Agreed, not set up yet' : 'Optional. Separate from recording.')}</T>
            </View>
          </View>
          {saved ? (
            <>
              <ScrollView style={styles.scroll} contentContainerStyle={{ paddingVertical: 12, gap: 12 }}>
                <T size={14} style={{ lineHeight: 21 }}>{t('Your agreement is saved. In this preview, voice recognition does not work yet.')}</T>
                <Status icon="mic-off" text={t('No voice sample was recorded.')} />
                <Status icon="finger-print" text={t('No voiceprint exists.')} />
                <Status icon="help-circle" text={t('Lango will ask you before it records a voice sample.')} />
                <T size={13} color={colors.inkSoft} style={{ lineHeight: 19 }}>{t('Until then Lango coaches everything it hears in a recording, as before. You can withdraw your agreement in Profile under Privacy and voice.')}</T>
              </ScrollView>
              <Button label={t('Done')} icon="checkmark" onPress={close} style={{ marginTop: 10, marginBottom: 10 }} />
            </>
          ) : <Ask onAgree={agree} onClose={close} canAgree={!!profile} />}
        </View>
      </View>
    </Modal>
  );
}

/**
 * The question itself. The agree button wakes up only once all five points have been on screen, so nobody
 * agrees to a voiceprint from the first two lines. It starts fresh every time the agreement opens.
 */
function Ask({ onAgree, onClose, canAgree }: { onAgree: () => void; onClose: () => void; canAgree: boolean }) {
  const { t } = useT();
  const [read, setRead] = useState(false);
  const size = useRef({ content: 0, view: 0 });
  const check = (y: number) => {
    const { content, view } = size.current;
    if (content && view && content - view - y < 28) setRead(true);
  };
  return (
    <>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingVertical: 12, gap: 12 }}
        onLayout={(e) => { size.current.view = e.nativeEvent.layout.height; check(0); }}
        onContentSizeChange={(_, h) => { size.current.content = h; check(0); }}
        onScroll={(e) => { if (!read) check(e.nativeEvent.contentOffset.y); }}
        scrollEventThrottle={120}
      >
        <FactList facts={VOICEPRINT_TERMS} color={VOICE_ACCENT} soft="#F0E8F8" />
        <T size={13} color={colors.inkSoft} style={{ lineHeight: 19 }}>{t('Tapping the button below agrees to voice recognition only. Nothing is recorded now.')}</T>
      </ScrollView>
      {read ? null : <T w="semibold" size={12} color={VOICE_ACCENT} style={{ textAlign: 'center', marginTop: 8 }}>{t('Scroll down to read all five points first.')}</T>}
      <Button label={t('I agree to voice recognition')} icon="checkmark" onPress={onAgree} disabled={!read || !canAgree} style={{ marginTop: read ? 10 : 6, backgroundColor: VOICE_ACCENT }} />
      <Pressable onPress={onClose} style={{ alignSelf: 'center', padding: 10, marginTop: 2 }} accessibilityRole="button">
        <T w="semibold" size={14} color={colors.inkFaint}>{t('No thanks')}</T>
      </Pressable>
    </>
  );
}

function Status({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.status}>
      <Ionicons name={icon} size={16} color={colors.inkSoft} />
      <T w="semibold" size={14} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 5, borderRadius: radius.pill },
  box: { backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: radius.md, padding: 12, marginTop: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(20,22,40,0.45)', alignItems: 'center', justifyContent: 'center', padding: 14 },
  card: { width: '100%', maxWidth: 440, maxHeight: '94%', backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, paddingBottom: 8, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.cardMuted, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10 },
});
