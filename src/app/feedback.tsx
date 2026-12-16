// Lets people tell the Lango team what they think. Sent to our server, which emails it to the team.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Button, Chip, Header, Screen, T, inputText, tap } from '@/components/ui';
import { useT } from '@/lib/useT';
import { FriendlyError, sendFeedback } from '@/lib/api';
import { useStore } from '@/lib/store';
import { colors, fonts, radius } from '@/lib/theme';

const KINDS = [
  { key: 'idea', label: 'Idea', icon: 'bulb-outline' },
  { key: 'problem', label: 'Problem', icon: 'bug-outline' },
  { key: 'praise', label: 'Something I love', icon: 'heart-outline' },
] as const;
type Kind = (typeof KINDS)[number]['key'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Feedback() {
  const router = useRouter();
  const { profile, sessions } = useStore();
  const { t, lang } = useT();
  const [kind, setKind] = useState<Kind>('idea');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const emailOk = !email.trim() || EMAIL_RE.test(email.trim());
  const canSend = message.trim().length >= 3 && emailOk && !sending;

  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    setError('');
    try {
      await sendFeedback({
        kind,
        message: message.trim(),
        email: email.trim(),
        name: profile?.name || '',
        platform: Platform.OS,
        version: Constants.expoConfig?.version || '',
        sessions: sessions.length,
        lang,
      });
      tap('success');
      setSent(true);
    } catch (e) {
      setError(e instanceof FriendlyError ? e.message : t('Could not send it. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title={t('Send feedback')} />
        <View style={styles.done}>
          <View style={styles.doneIcon}><Ionicons name="checkmark" size={40} color={colors.white} /></View>
          <T w="bold" size={22} style={{ marginTop: 18 }}>{t('Thank you!')}</T>
          <T size={15} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 6 }}>
            {t(email.trim() ? 'We read every message, and we will reply to you by email.' : 'We read every message. It helps us make Lango better.')}
          </T>
          <Button label={t('Done')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} style={{ marginTop: 26, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('Send feedback')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <T size={14} color={colors.inkSoft}>{t('Tell us what to improve, what went wrong, or what you enjoy. It goes straight to the Lango team.')}</T>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {KINDS.map((k) => (
              <Chip key={k.key} label={t(k.label)} icon={k.icon} active={kind === k.key} onPress={() => setKind(k.key)} />
            ))}
          </View>

          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            placeholder={t(kind === 'problem' ? 'What happened? What did you expect?' : kind === 'praise' ? 'What do you like most?' : 'What would make Lango better for you?')}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, { minHeight: 160 }, inputText(message, t('What would make Lango better for you?'))]}
            textAlignVertical="top"
            maxLength={2000}
            accessibilityLabel={t('Your feedback')}
          />

          <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 18, marginBottom: 8 }}>{t('Your email (optional, if you would like a reply)')}</T>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, { marginTop: 0 }, inputText(email, '', true), !emailOk && { borderColor: colors.grammar }]}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            maxLength={120}
            accessibilityLabel={t('Your email, optional')}
          />
          {!emailOk ? <T size={12} color={colors.grammar} style={{ marginTop: 6 }}>{t('That email does not look right.')}</T> : null}

          {error ? (
            <View style={styles.error}>
              <Ionicons name="information-circle" size={20} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>{error}</T>
            </View>
          ) : null}

          <Button label={t(sending ? 'Sending...' : 'Send feedback')} icon="send" loading={sending} disabled={!canSend} onPress={submit} style={{ marginTop: 20 }} />
          <T size={12} color={colors.inkFaint} style={{ textAlign: 'center', marginTop: 12 }}>
            {t('We only use your email to reply to this message.')}
          </T>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { marginTop: 16, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, padding: 16, fontSize: 16, lineHeight: 22, fontFamily: fonts.regular, color: colors.ink },
  error: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 16, backgroundColor: colors.grammarSoft, borderRadius: radius.md, padding: 12 },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  doneIcon: { width: 78, height: 78, borderRadius: 39, backgroundColor: colors.good, alignItems: 'center', justifyContent: 'center' },
});
