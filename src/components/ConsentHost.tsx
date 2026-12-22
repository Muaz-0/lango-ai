// The question asked before the first recording, shown inside the app (not the browser's confirm(), which some
// browsers answer with "no" without ever showing it). Two separate steps, each with its own "I agree":
// 1. the Terms of Service and the Privacy Policy, both one tap away to read;
// 2. recording and AI processing, with the facts as the code really behaves.
// Voice recognition is never asked here. Only steps the person has not agreed to are shown.
// On the web the card is drawn outside the app's root view, so it sets its own direction for Arabic.
import { useEffect, useSyncExternalStore } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, T, tap } from '@/components/ui';
import { consentQuestion, consentText, documentUrl, POLICY_VERSION } from '@/lib/consent';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';

type Fact = { icon: keyof typeof Ionicons.glyphMap; title: string; text: string };

/** How recording and AI processing work. Every line is checked against the code; change them together. */
export const RECORDING_FACTS: Fact[] = [
  { icon: 'mic', title: 'When recording starts', text: 'Only after you tap the microphone or start a call. In a call with Santa, the microphone opens for each of your answers. A recording sign and a stop button stay on screen until it ends. If you leave the app, the recording stops or, where your phone or browser allows it, goes on until you stop it.' },
  { icon: 'ear', title: 'What is captured', text: 'Everything your microphone hears while recording, including people near you. Ask them first.' },
  { icon: 'cloud-upload', title: 'How it is processed and who receives it', text: 'Your recording goes over an encrypted connection to the Lango server, which passes it to Groq to be written down as text. The text is coached by AI models at Nebius, Shelled AI or Groq. Sentences read aloud are voiced from text by Shelled AI (ElevenLabs voices) or Groq. In the paragraph challenge, the speech recognition of your phone or browser follows your words under its own terms.' },
  { icon: 'phone-portrait', title: 'Where it is stored', text: 'Recordings stay on this device. The Lango server does not save your audio. Only if you create an account, your transcripts, feedback and practice results are stored with it. Recordings are never uploaded to your account.' },
  { icon: 'time', title: 'How long it is kept', text: 'On this device until you delete it (Lango keeps your latest 300 sessions). In your account until you delete the account. The AI services keep what they receive under their own policies. Lango cannot check how long.' },
  { icon: 'trash', title: 'How to delete it', text: 'Delete one recording or one session on its page, or everything in Profile under Privacy and voice. Lango cannot delete or confirm deletion of copies held by the AI services.' },
];

export function FactList({ facts, color = colors.brand, soft = colors.brandSoft }: { facts: Fact[]; color?: string; soft?: string }) {
  const { t } = useT();
  return (
    <View style={{ gap: 12 }}>
      {facts.map((f) => (
        <View key={f.title} style={styles.fact}>
          <View style={[styles.factIcon, { backgroundColor: soft }]}><Ionicons name={f.icon} size={15} color={color} /></View>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={14}>{t(f.title)}</T>
            <T size={13} color={colors.inkSoft} style={{ lineHeight: 19 }}>{t(f.text)}</T>
          </View>
        </View>
      ))}
    </View>
  );
}

/** A row that opens one of the two documents. */
export function DocumentLink({ doc }: { doc: 'terms' | 'privacy' }) {
  const { t } = useT();
  const label = t(doc === 'terms' ? 'Read the Terms of Service' : 'Read the Privacy Policy');
  return (
    <Pressable onPress={() => { tap(); Linking.openURL(documentUrl(doc)).catch(() => {}); }} style={({ pressed }) => [styles.doc, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="link" accessibilityLabel={label}>
      <Ionicons name={doc === 'terms' ? 'document-text' : 'shield-checkmark'} size={18} color={colors.brand} />
      <T w="semibold" size={14} color={colors.brand} style={{ flex: 1 }}>{label}</T>
      <Ionicons name={dirIcon('open-outline')} size={16} color={colors.brand} />
    </Pressable>
  );
}

export function ConsentHost() {
  const { t, rtl } = useT();
  const view = useSyncExternalStore(consentQuestion.subscribe, consentQuestion.view, consentQuestion.view);
  useEffect(() => consentQuestion.mount(), []);
  const no = consentQuestion.refuse;
  const documents = view?.step === 'documents';
  return (
    <Modal visible={!!view} transparent animationType="fade" onRequestClose={no} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={no} accessibilityLabel={t('Not now')} />
        {view ? (
          <View style={[styles.card, { direction: rtl ? 'rtl' : 'ltr' }]} accessibilityViewIsModal accessibilityRole="alert">
            <View style={styles.head}>
              <View style={styles.icon}><Ionicons name={documents ? 'document-text' : 'mic'} size={20} color={colors.white} /></View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={17} style={{ lineHeight: 22 }}>{t(consentText.title)}</T>
                <T w="semibold" size={12} color={colors.brand}>
                  {view.total > 1 ? `${t('Step {n} of {total}', { n: view.index + 1, total: view.total })} · ` : ''}{t(documents ? 'Terms and privacy' : 'Recording and AI processing')}
                </T>
              </View>
            </View>
            {/* The step is its own scroll area, so the two buttons are always on screen, however small the phone. */}
            <ScrollView key={view.step} style={styles.scroll} contentContainerStyle={{ paddingVertical: 12 }}>
              {documents ? (
                <View style={{ gap: 10 }}>
                  <T size={14} color={colors.inkSoft} style={{ lineHeight: 21 }}>{t('The Terms of Service are the rules for using Lango. The Privacy Policy says what happens to your recordings, text and practice history.')}</T>
                  <DocumentLink doc="terms" />
                  <DocumentLink doc="privacy" />
                  <T size={13} color={colors.inkSoft} style={{ lineHeight: 19 }}>{t('Tapping I agree accepts these two documents, version {v}. It does not turn on recording or voice recognition. Each of those is asked separately.', { v: POLICY_VERSION })}</T>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  <FactList facts={RECORDING_FACTS} />
                  <T size={13} color={colors.inkSoft} style={{ lineHeight: 19 }}>{t('Tapping I agree lets Lango record when you tap the microphone and send your recordings and text to these AI services for your feedback. It does not turn on voice recognition.')}</T>
                </View>
              )}
            </ScrollView>
            <Button label={t('I agree')} icon="checkmark" onPress={consentQuestion.agree} style={{ marginTop: 10 }} />
            <Pressable onPress={no} style={{ alignSelf: 'center', padding: 10, marginTop: 2 }} accessibilityRole="button">
              <T w="semibold" size={14} color={colors.inkFaint}>{t('Not now')}</T>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,22,40,0.45)', alignItems: 'center', justifyContent: 'center', padding: 14 },
  card: { width: '100%', maxWidth: 440, maxHeight: '94%', backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, paddingBottom: 8, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  fact: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  factIcon: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  doc: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brandSoft, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, minHeight: 46 },
});
