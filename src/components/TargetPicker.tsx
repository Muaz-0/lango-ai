import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, T, tap } from '@/components/ui';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { TARGETS, VARIETIES, type Target, type Variety } from '@/lib/target';

/** Which language to practice and, for Arabic, which kind. */
/** compact: one line of small chips, for screens where the space is needed for something else. */
export function TargetPicker({ target, variety, onChange, light = false, compact = false }: { target: Target; variety: Variety; onChange: (t: Target, v: Variety) => void; light?: boolean; compact?: boolean }) {
  const { t } = useT();
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TARGETS.map((o) => {
          const on = target === o.key;
          return (
            <Pressable
              key={o.key}
              onPress={() => { if (!on) { tap(); onChange(o.key, variety); } }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(o.label)}
              style={[compact ? styles.chip : styles.tile, on ? styles.tileOn : null, light && !on ? { backgroundColor: colors.card } : null]}
            >
              <T w="bold" size={compact ? 14 : 15} color={on ? colors.brand : colors.ink} numberOfLines={1}>{t(o.label)}</T>
              {compact ? null : <T size={11} color={colors.inkSoft} style={{ lineHeight: 15 }}>{t(o.sub)}</T>}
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
  // Two per row; an odd last tile keeps the same width instead of stretching.
  tile: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%', borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, paddingVertical: 11, paddingHorizontal: 11 },
  chip: { borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, paddingVertical: 8, paddingHorizontal: 12 },
  tileOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
});
