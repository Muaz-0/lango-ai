import { useState } from 'react';
import { langInText } from '@/lib/i18n';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { Button, Chip, Header, Screen, T, inputText, tap } from '@/components/ui';
import { useT } from '@/lib/useT';
import { Analyzing } from '@/components/Analyzing';
import { countWords } from '@/lib/analysis';
import { samplesFor, WRITE_EXAMPLE } from '@/lib/samples';
import { TargetPicker } from '@/components/TargetPicker';
import { usePracticeLanguage } from '@/lib/usePractice';
import { targetName, varietyLabel } from '@/lib/target';
import { useStore } from '@/lib/store';
import { useRunSession } from '@/lib/useRunSession';
import { ensureAiConsent } from '@/lib/consent';
import { FriendlyError } from '@/lib/api';
import { textMismatch } from '@/lib/textLang';
import { LanguageMismatch } from '@/components/LanguageMismatch';
import type { Target } from '@/lib/target';
import { colors, CONTEXTS, ContextKey, fonts, radius } from '@/lib/theme';

export default function Write() {
  const params = useLocalSearchParams<{ context?: string }>();
  const { profile, patchProfile } = useStore();
  const initial = (CONTEXTS.some((c) => c.key === params.context) ? params.context : profile?.goal || 'casual') as ContextKey;
  const [context, setContext] = useState<ContextKey>(initial);
  const [text, setText] = useState('');
  const { step, run } = useRunSession();
  // What happened to the last tap on "Check", so the button never seems to do nothing.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; ref?: string } | null>(null);
  // The text looks like another language: ask before it is scored (checked on the device, no network).
  const [mismatch, setMismatch] = useState<{ heard: Target | 'other'; as: Target; text: string } | null>(null);
  const { t } = useT();
  const words = countWords(text);
  const { target, variety, setPractice } = usePracticeLanguage();
  const samples = samplesFor(target);

  /** Sends the text for coaching as `as`. Unless `force`, a text clearly in another language stops at the mismatch card. */
  async function check(body: string, as: Target, force: boolean) {
    if (busy) return;
    setProblem(null);
    setMismatch(null);
    const heard = force ? null : textMismatch(body, as);
    if (heard) {
      setMismatch({ heard: heard as Target | 'other', as, text: body });
      return;
    }
    setBusy(true);
    try {
      if (!(await ensureAiConsent(profile, patchProfile))) {
        setProblem({ message: t('Nothing was sent. Lango needs your OK before the AI coach can check your text.') });
        return;
      }
      await run({ transcript: body, context, source: 'text', target: as, variety });
    } catch (e) {
      setProblem(e instanceof FriendlyError ? { message: e.message, ref: e.ref } : { message: t('Something went wrong. Please try again.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('Type or paste')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
          <T size={14} color={colors.inkSoft}>{t('Paste a message, an email, or write what you want to say. Lango will check it like a coach.')}</T>
          <View style={{ marginTop: 16 }}>
            <TargetPicker target={target} variety={variety} onChange={setPractice} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {CONTEXTS.map((c) => (
              <Chip key={c.key} label={t(c.label)} icon={c.icon as any} active={context === c.key} onPress={() => setContext(c.key)} />
            ))}
          </View>
          <TextInput
            value={text}
            onChangeText={(v) => { setText(v); if (mismatch) setMismatch(null); }}
            multiline
            placeholder={WRITE_EXAMPLE[target]}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, inputText(text, WRITE_EXAMPLE[target], true)]}
            textAlignVertical="top"
            maxLength={4000}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            <T size={12} color={colors.inkFaint}>{t('{n} words', { n: words })}</T>
            {text ? <Pressable onPress={() => setText('')}><T w="semibold" size={12} color={colors.brand}>{t('Clear')}</T></Pressable> : null}
          </View>
          <Button
            label={words < 5 ? t('Write at least 5 words') : t('Check my {language}', { language: langInText(targetName(target)) })}
            icon="sparkles"
            disabled={words < 5 || busy}
            loading={busy}
            onPress={() => check(text, target, false)}
            style={{ marginTop: 16 }}
          />
          {mismatch ? (
            <View style={{ marginTop: 12 }}>
              <LanguageMismatch
                typed
                heard={mismatch.heard}
                as={mismatch.as}
                onSwitch={(heard) => { setPractice(heard, variety); check(mismatch.text, heard, true); }}
                onKeep={() => check(mismatch.text, mismatch.as, true)}
              />
            </View>
          ) : null}
          {problem ? (
            <View style={styles.problem} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle" size={18} color={colors.grammar} />
              <View style={{ flex: 1 }}>
                <T size={13} color={colors.ink}>{problem.message}</T>
                {problem.ref ? <T size={11} color={colors.inkFaint} style={{ marginTop: 2 }}>{t('Ref')} {problem.ref}</T> : null}
              </View>
            </View>
          ) : null}

          <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 26, marginBottom: 10 }}>{t('Or start from a sample')}</T>
          {samples.map((s) => (
            <Pressable key={s.title} onPress={() => { tap(); setText(s.text); setContext(s.context); if (s.variety) setPractice('ar', s.variety); }} style={styles.sample}>
              <Ionicons name="document-text-outline" size={20} color={colors.brand} />
              <T w="medium" size={14} style={{ flex: 1, minWidth: 0 }}>{t(s.title)}{s.variety ? ` · ${t(varietyLabel(s.variety))}` : ''}</T>
              <T size={12} color={colors.inkFaint}>{t('Use')}</T>
            </Pressable>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
      {step ? <Analyzing step={step} textOnly target={target} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { marginTop: 16, minHeight: 180, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, padding: 16, fontSize: 16, lineHeight: 24, fontFamily: fonts.regular, color: colors.ink },
  problem: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.grammar },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: colors.line },
});
