import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, T, tap } from '@/components/ui';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { TARGETS, VARIETIES, type Target, type Variety } from '@/lib/target';

// t('For work, study and travel') t('Fusha or a spoken dialect')
const SUB: Record<Target, string> = { en: 'For work, study and travel', ar: 'Fusha or a spoken dialect' };

/** Which language to practice and, for Arabic, which kind. */
export function TargetPicker({ target, variety, onChange, light = false }: { target: Target; variety: Variety; onChange: (t: Target, v: Variety) => void; light?: boolean }) {
  const { t } = useT();
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {TARGETS.map((o) => {
          const on = target === o.key;
          return (
            <Pressable
              key={o.key}
              onPress={() => { if (!on) { tap(); onChange(o.key, variety); } }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(o.label)}
              style={[styles.tile, on ? styles.tileOn : null, light && !on ? { backgroundColor: colors.card } : null]}
            >
              <T w="bold" size={16} color={on ? colors.brand : colors.ink}>{t(o.label)}</T>
              <T size={12} color={colors.inkSoft}>{t(SUB[o.key])}</T>
            </Pressable>
          );
        })}
      </View>
      {target === 'ar' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {VARIETIES.map((v) => (
              <Chip key={v.key} label={t(v.label)} active={variety === v.key} color={colors.violet1} onPress={() => onChange('ar', v.key)} />
            ))}
          </View>
          <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>
            {t('Fusha is understood everywhere. Dialects are what people speak every day.')}
          </T>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, paddingVertical: 12, paddingHorizontal: 14 },
  tileOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
});
