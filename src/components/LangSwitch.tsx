import { Pressable, StyleSheet, View } from 'react-native';
import { T, tap } from '@/components/ui';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';
import type { Lang } from '@/lib/i18n';

const OPTIONS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'ar', label: 'العربية' },
  { key: 'fr', label: 'Français' },
  { key: 'es', label: 'Español' },
];

/** The app language. Each option is written in its own language so anyone can find theirs. */
export function LangSwitch({ light = false }: { light?: boolean }) {
  const { lang, setLang, t } = useT();
  return (
    <View style={[styles.wrap, light ? styles.wrapLight : null]} accessibilityRole="radiogroup" accessibilityLabel={t('App language')}>
      {OPTIONS.map((o) => {
        const on = lang === o.key;
        return (
          <Pressable
            key={o.key}
            onPress={() => { if (!on) { tap(); setLang(o.key); } }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            hitSlop={4}
            style={[styles.opt, on ? (light ? styles.onLight : styles.on) : null]}
          >
            <T w="semibold" size={13} style={{ lineHeight: 20 }} color={on ? (light ? colors.brand : colors.white) : light ? colors.white : colors.inkSoft}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: colors.cardMuted, borderRadius: 12, padding: 3, gap: 2 },
  wrapLight: { backgroundColor: 'rgba(255,255,255,0.2)' },
  opt: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, minWidth: 62, alignItems: 'center' },
  on: { backgroundColor: colors.brand },
  onLight: { backgroundColor: colors.white },
});
