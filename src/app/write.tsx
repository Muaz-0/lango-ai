import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Button, Chip, Header, Screen, T, tap } from '@/components/ui';
import { Analyzing } from '@/components/Analyzing';
import { countWords } from '@/lib/analysis';
import { SAMPLES } from '@/lib/samples';
import { useStore } from '@/lib/store';
import { useRunSession } from '@/lib/useRunSession';
import { ensureAiConsent } from '@/lib/consent';
import { colors, CONTEXTS, ContextKey, fonts, radius } from '@/lib/theme';

export default function Write() {
  const params = useLocalSearchParams<{ context?: string }>();
  const { profile, saveProfile } = useStore();
  const initial = (CONTEXTS.some((c) => c.key === params.context) ? params.context : profile?.goal || 'casual') as ContextKey;
  const [context, setContext] = useState<ContextKey>(initial);
  const [text, setText] = useState('');
  const { step, run } = useRunSession();
  const words = countWords(text);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Type or paste" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
          <T size={14} color={colors.inkSoft}>Paste a message, an email, or write what you want to say. Lango will check it like a coach.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {CONTEXTS.map((c) => (
              <Chip key={c.key} label={c.label} icon={c.icon as any} active={context === c.key} onPress={() => setContext(c.key)} />
            ))}
          </View>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="For example: Yesterday I go to the office and we discuss about the new project..."
            placeholderTextColor={colors.inkFaint}
            style={styles.input}
            textAlignVertical="top"
            maxLength={4000}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            <T size={12} color={colors.inkFaint}>{words} words</T>
            {text ? <Pressable onPress={() => setText('')}><T w="semibold" size={12} color={colors.brand}>Clear</T></Pressable> : null}
          </View>
          <Button
            label={words < 5 ? 'Write at least 5 words' : 'Check my English'}
            icon="sparkles"
            disabled={words < 5}
            onPress={async () => {
              if (await ensureAiConsent(profile, saveProfile)) run({ transcript: text, context, source: 'text' });
            }}
            style={{ marginTop: 16 }}
          />

          <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 26, marginBottom: 10 }}>Or start from a sample</T>
          {SAMPLES.map((s) => (
            <Pressable key={s.title} onPress={() => { tap(); setText(s.text); setContext(s.context); }} style={styles.sample}>
              <Ionicons name="document-text-outline" size={20} color={colors.brand} />
              <T w="medium" size={14} style={{ flex: 1 }}>{s.title}</T>
              <T size={12} color={colors.inkFaint}>Use</T>
            </Pressable>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
      {step ? <Analyzing step={step} textOnly /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { marginTop: 16, minHeight: 180, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, padding: 16, fontSize: 16, lineHeight: 24, fontFamily: fonts.regular, color: colors.ink },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: colors.line },
});
