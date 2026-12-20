// The learner's own first language. Separate from the app language and from the language they practice.
import { useState } from 'react';
import { View } from 'react-native';
import { Chip, T } from './ui';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';
import type { Lang } from '@/lib/i18n';

/** Each language is written in its own language so anyone can find theirs. */
export const NATIVE_NAMES: Record<Lang, string> = { en: 'English', ar: 'العربية', fr: 'Français', es: 'Español', de: 'Deutsch' };
const OTHERS: Lang[] = ['ar', 'fr', 'es', 'de'];

/**
 * Onboarding: "Is English your native language?" Yes sets English and asks nothing more;
 * No asks which of the other supported languages it is.
 */
export function NativeQuestion({ value, onChange }: { value: Lang | null; onChange: (l: Lang | null) => void }) {
  const { t } = useT();
  // "No" with no language picked yet: nothing is saved until they choose one.
  const [saidNo, setSaidNo] = useState(value !== null && value !== 'en');
  const no = saidNo && value !== 'en';
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
        <Chip label={t('Yes, English is my native language')} active={value === 'en'} onPress={() => { setSaidNo(false); onChange('en'); }} />
        <Chip label={t('No, English is not my native language')} active={no} onPress={() => { if (!no) { setSaidNo(true); onChange(null); } }} />
      </View>
      {no ? (
        <>
          <T w="semibold" size={14} style={{ marginTop: 14, marginBottom: 8 }}>{t('What is your native language?')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
            {OTHERS.map((l) => <Chip key={l} label={NATIVE_NAMES[l]} active={value === l} color={colors.violet1} onPress={() => onChange(l)} />)}
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Settings: any supported language, changeable at any time. */
export function NativePicker({ value, onChange }: { value: Lang; onChange: (l: Lang) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
      {(['en', ...OTHERS] as Lang[]).map((l) => <Chip key={l} label={NATIVE_NAMES[l]} active={value === l} color={colors.violet1} onPress={() => onChange(l)} />)}
    </View>
  );
}
