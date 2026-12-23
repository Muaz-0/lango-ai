// Feedback: what Lango noticed about the learner, one short note at a time. The notes are counted on the
// phone from saved recordings (see performance.ts). Nothing is asked from the server and nothing is made up.
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SlidingLines } from './SlidingLines';
import { T } from './ui';
import { ltr } from '@/lib/i18n';
import { notes, type MetricKey, type Span } from '@/lib/performance';
import type { Learning, Session } from '@/lib/types';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

const WHEN: Record<Span, string> = { day: 'Today', week: 'This week', month: 'This month', half: 'Last 6 months' };

export function FeedbackCard({ sessions, learning, now, span, target, names }: {
  sessions: Session[]; learning: Learning; now: number; span: Span; target: string; names: Record<MetricKey, string>;
}) {
  const { t } = useT();
  const found = useMemo(() => notes(sessions, learning.skills, now, span, target), [sessions, learning, now, span, target]);
  const lines = found.length
    ? found.map((n) => t(n.text, {
      ...n.vars,
      // A learner's own word keeps its direction inside a right-to-left sentence.
      ...(typeof n.vars?.word === 'string' ? { word: ltr(n.vars.word) } : null),
      ...(n.metric ? { name: t(names[n.metric]) } : null),
    }))
    : [t('Nothing recorded in this period yet. Speak, and your notes show here.')];
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="chatbubble-ellipses" size={18} color={colors.white} />
        <T w="bold" size={15} color={colors.white} style={{ flex: 1 }} accessibilityRole="header">{t('Feedback')}</T>
        <View style={styles.when}><T w="semibold" size={11} color={colors.brand}>{t(WHEN[span])}</T></View>
      </View>
      {/* A new period starts from its first note. */}
      <SlidingLines key={span} lines={lines} size={18} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.brand, borderRadius: radius.lg, padding: 16, marginTop: 12, gap: 10, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  when: { backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
});
