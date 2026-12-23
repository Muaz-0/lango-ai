// The top of My performance, the way a health app shows a week: one ring per measure with its number
// beside it, then how much Lango looked at to get them. Every number is counted from the learner's own
// recordings; a measure with nothing to go on shows an empty ring and a dash.
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { T, tap } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export type Ring = { key: string; title: string; color: string; value: number | null; change: number | null };


export function Rings({ rings, onPick, note, children }: {
  rings: Ring[];
  /** With it, a tap on a measure opens its story. Without it the rings only show. */
  onPick?: (key: string) => void;
  note?: string;
  children?: React.ReactNode;
}) {
  const { t } = useT();
  // Smaller rings on a narrow phone, so the names beside them are never cut.
  const narrow = useWindowDimensions().width < 380;
  const SIZE = narrow ? 120 : 148;
  const STROKE = narrow ? 11 : 13;
  const STEP = narrow ? 13 : 16;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={{ width: SIZE, height: SIZE, flexShrink: 0 }} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '-90deg' }] }}>
            {rings.map((r, i) => {
              const radiusOf = SIZE / 2 - STROKE / 2 - i * STEP;
              const around = 2 * Math.PI * radiusOf;
              const part = r.value == null ? 0 : Math.max(0.02, Math.min(1, r.value / 10));
              return [
                <Circle key={`${r.key}-t`} cx={SIZE / 2} cy={SIZE / 2} r={radiusOf} stroke={r.color} strokeOpacity={0.15} strokeWidth={STROKE} fill="none" />,
                part ? <Circle key={r.key} cx={SIZE / 2} cy={SIZE / 2} r={radiusOf} stroke={r.color} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${around} ${around}`} strokeDashoffset={around * (1 - part)} /> : null,
              ];
            })}
          </Svg>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          {rings.map((r) => (
            <Pressable key={r.key} disabled={!onPick} onPress={() => { tap(); onPick?.(r.key); }} accessibilityRole={onPick ? 'button' : undefined} accessibilityLabel={`${t(r.title)}: ${r.value ?? '-'} ${t('out of 10')}`} style={styles.legend}>
              <View style={[styles.dot, { backgroundColor: r.color }]} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="medium" size={12} color={colors.inkSoft} numberOfLines={1}>{t(r.title)}</T>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5 }}>
                  <T w="extrabold" size={19} color={r.color} style={{ lineHeight: 24 }}>{r.value == null ? '-' : r.value}</T>
                  <T size={11} color={colors.inkFaint}>/10</T>
                  {r.change ? <T w="bold" size={11} color={r.change > 0 ? colors.good : colors.grammar}>{`${r.change > 0 ? '▲' : '▼'} ${Math.abs(r.change)}`}</T> : null}
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
      {note ? <T size={11} color={colors.inkFaint} style={{ marginTop: 10, lineHeight: 16 }}>{note}</T> : null}
      {children}
    </View>
  );
}

export type Checked = { recordings: number; words: number; grammar: number; fillers: number; vocabulary: number; minutes: number };

const TILES: { key: keyof Checked; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; soft: string }[] = [
  { key: 'words', label: 'Words checked', icon: 'chatbubbles', color: colors.accent, soft: colors.accentSoft },
  { key: 'grammar', label: 'Grammar fixes', icon: 'construct', color: colors.grammar, soft: colors.grammarSoft },
  { key: 'fillers', label: 'Filler words', icon: 'chatbubble-ellipses', color: colors.filler, soft: colors.fillerSoft },
  { key: 'vocabulary', label: 'Better words', icon: 'book', color: colors.vocab, soft: colors.vocabSoft },
  { key: 'recordings', label: 'Recordings', icon: 'mic', color: colors.brand, soft: colors.brandSoft },
  { key: 'minutes', label: 'Minutes spoken', icon: 'time', color: colors.good, soft: colors.goodSoft },
];

export function Analyzed({ checked }: { checked: Checked }) {
  const { t } = useT();
  const narrow = useWindowDimensions().width < 360;
  return (
    <View style={styles.card}>
      <T w="bold" size={16} accessibilityRole="header">{t('What Lango analyzed')}</T>
      <View style={styles.tiles}>
        {TILES.map((x) => (
          <View key={x.key} style={[styles.tile, narrow && { width: '48.5%' }, { backgroundColor: x.soft }]} accessible accessibilityLabel={`${t(x.label)}: ${checked[x.key]}`}>
            <Ionicons name={x.icon} size={17} color={x.color} />
            <T w="extrabold" size={19} style={{ lineHeight: 25 }}>{checked[x.key]}</T>
            <T size={11} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t(x.label)}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, marginTop: 12 },
  tile: { width: '31.5%', borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', gap: 2 },
});
