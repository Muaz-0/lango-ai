// The extra parts of the "See an example" view of My performance: a banner that says it is sample data,
// mistakes by kind over the sample year, one sentence checked word by word, and what happens to a mistake
// next. All of it is made up (see demoData.ts) and says so; nothing here is saved.
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MARK_LOOK, MarkedText } from './MarkedTranscript';
import { T, tap } from './ui';
import { fillerSpans } from '@/lib/analysis';
import type { ExampleKind, ExampleTrend } from '@/lib/demoData';
import { markRuns } from '@/lib/words';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

const KIND: Record<ExampleKind, { title: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  tense: { title: 'Past tense', color: colors.grammar, icon: 'time' },
  agreement: { title: 'Agreement', color: colors.brand, icon: 'git-compare' },
  article: { title: 'Articles', color: colors.vocab, icon: 'text' },
  preposition: { title: 'Prepositions', color: colors.pron, icon: 'locate' },
  vocabulary: { title: 'Word choice', color: colors.accent, icon: 'book' },
  filler: { title: 'Filler words', color: colors.filler, icon: 'chatbubble-ellipses' },
};

// The sample sentence is what the learner of English said, so it stays in English in every app language.
const SAID = 'Um, yesterday I go to the office and we discussed about the new project. It was very nice, you know.';
const FIXES = [
  { quote: 'I go', fix: 'I went', issue: 'Past tense' },
  { quote: 'discussed about', fix: 'discussed', issue: 'No "about" after "discuss"' },
];
const BETTER = [{ quote: 'very nice', better: 'really productive' }];
const RUNS = () => markRuns(SAID, FIXES, BETTER, fillerSpans(SAID, 'en'));

export function ExampleBanner({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  return (
    <View style={styles.banner}>
      <Ionicons name="flask" size={20} color={colors.white} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={14} color={colors.white}>{t('Example with sample data')}</T>
        <T size={12} color="rgba(255,255,255,0.92)">{t('Not your results. Yours start from your own recordings.')}</T>
      </View>
      <Pressable onPress={() => { tap(); onClose(); }} accessibilityRole="button" accessibilityLabel={t('Close the example')} hitSlop={6} style={styles.close}>
        <Ionicons name="close" size={20} color={colors.brand} />
      </Pressable>
    </View>
  );
}

export function ExampleDetail({ trends }: { trends: ExampleTrend[] }) {
  const { t } = useT();
  const top = Math.max(1, ...trends.map((x) => x.then));
  return (
    <>
      <View style={styles.card}>
        <T w="bold" size={16} accessibilityRole="header">{t('Every mistake, counted')}</T>
        <T size={12} color={colors.inkSoft}>{t('Per 100 words: first month, then the last month.')}</T>
        {trends.map((x) => {
          const k = KIND[x.kind];
          return (
            <View key={x.kind} style={{ marginTop: 14 }} accessible accessibilityLabel={`${t(k.title)}: ${x.then}, ${x.now}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name={k.icon} size={15} color={k.color} />
                <T w="semibold" size={13} style={{ flex: 1 }}>{t(k.title)}</T>
                <T size={13} color={colors.inkFaint}>{x.then}</T>
                <Ionicons name="arrow-down" size={12} color={colors.good} />
                <T w="bold" size={15}>{x.now}</T>
              </View>
              <View style={styles.track}><View style={[styles.fill, { width: `${(x.then / top) * 100}%`, backgroundColor: colors.line }]} /></View>
              <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(3, (x.now / top) * 100)}%`, backgroundColor: k.color }]} /></View>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <T w="bold" size={16} accessibilityRole="header">{t('One sentence, checked')}</T>
        <View style={{ marginTop: 8 }}><MarkedText runs={RUNS()} target="en" /></View>
        <View style={styles.legend}>
          {(['grammar', 'filler', 'vocabulary'] as const).map((k) => (
            <View key={k} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: MARK_LOOK[k].color }]} />
              <T size={12} color={colors.inkSoft}>{t(MARK_LOOK[k].label)}</T>
            </View>
          ))}
        </View>
        {FIXES.map((f) => (
          <View key={f.quote} style={styles.fix}>
            <Ionicons name="checkmark-circle" size={16} color={colors.good} />
            <T w="semibold" size={14} style={{ flex: 1 }} content>{`${f.quote} → ${f.fix}`}</T>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <T w="bold" size={16} accessibilityRole="header">{t('Then you master them')}</T>
        <Stage icon="trophy" color={colors.good} title={t('Mastered')} text="we was → we were" />
        <Stage icon="trending-up" color={colors.accent} title={t('Improving')} text="I go → I went" />
        <Stage icon="barbell" color={colors.brand} title={t('To practice')} text="discussed about → discussed" />
      </View>
    </>
  );
}

function Stage({ icon, color, title, text }: { icon: keyof typeof Ionicons.glyphMap; color: string; title: string; text: string }) {
  return (
    <View style={styles.stage}>
      <View style={[styles.dot, { backgroundColor: color }]}><Ionicons name={icon} size={16} color={colors.white} /></View>
      <T w="semibold" size={13} style={{ flex: 1 }} content>{text}</T>
      <T w="bold" size={12} color={color}>{title}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brand, borderRadius: radius.lg, padding: 14, marginTop: 12 },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  track: { height: 7, borderRadius: 4, marginTop: 4 },
  fill: { height: 7, borderRadius: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8, marginBottom: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
