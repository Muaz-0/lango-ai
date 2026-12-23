import type React from 'react';
// One learning target, as a card (with an example and a Practice button) or as a compact row.
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { Diff } from './SentenceHelp';
import { categoryName, diffRange, skillTitle, statusLook } from '@/lib/skillText';
import { shownStatus } from '@/lib/skills';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon, tr } from '@/lib/i18n';
import type { Skill } from '@/lib/types';

/** "3 times in 2 recordings", from the saved counts only. */
export function heardText(s: Skill) {
  const n = s.count;
  const m = s.from.length;
  if (n <= 1) return tr('Heard once');
  if (m <= 1) return tr('Heard {n} times in one recording', { n });
  return tr('Heard {n} times in {m} recordings', { n, m });
}

export function StatusChip({ skill, now }: { skill: Skill; now: number }) {
  const look = statusLook(shownStatus(skill, now));
  return (
    <View style={[styles.chip, { backgroundColor: look.bg }]}>
      <T w="semibold" size={11} color={look.color}>{look.text}</T>
    </View>
  );
}

export function SkillCard({ skill, now, onPress, action, badge }: { skill: Skill; now: number; onPress: () => void; action?: string; badge?: React.ReactNode }) {
  const e = skill.examples[0];
  const d = e && e.fix ? diffRange(e.quote, e.fix) : null;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.card, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={`${action || tr('Practice')}: ${skillTitle(skill)}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T w="semibold" size={12} color={colors.inkFaint} style={{ flex: 1 }}>{categoryName(skill.category)}</T>
        {badge}
        <StatusChip skill={skill} now={now} />
      </View>
      <T w="bold" size={18} style={{ marginTop: 4 }} content>{skillTitle(skill)}</T>
      <T size={12} color={colors.inkSoft}>{heardText(skill)}</T>
      {e && e.fix ? (
        <View style={styles.example}>
          <View style={styles.line}>
            <Ionicons name="close-circle" size={15} color={colors.grammar} style={{ marginTop: 3 }} />
            <Diff text={e.quote} range={d?.before ?? null} />
          </View>
          <View style={styles.line}>
            <Ionicons name="checkmark-circle" size={15} color={colors.good} style={{ marginTop: 3 }} />
            <Diff text={e.fix} range={d?.after ?? null} good />
          </View>
        </View>
      ) : null}
      {e?.why ? <T size={13} color={colors.inkSoft} numberOfLines={2} style={{ marginTop: 8 }} content>{e.why}</T> : null}
      <View style={styles.cta}>
        <Ionicons name="barbell" size={16} color={colors.white} />
        <T w="semibold" size={14} color={colors.white}>{action || tr('Practice')}</T>
      </View>
    </Pressable>
  );
}

export function SkillRow({ skill, now, onPress }: { skill: Skill; now: number; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={skillTitle(skill)}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={15} numberOfLines={1} content>{skillTitle(skill)}</T>
        <T size={12} color={colors.inkSoft} numberOfLines={2}>{categoryName(skill.category)} · {heardText(skill)}</T>
      </View>
      <StatusChip skill={skill} now={now} />
      <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginBottom: 12, ...shadow },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  example: { marginTop: 10, padding: 10, borderRadius: radius.md, backgroundColor: colors.bg, gap: 4 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, height: 42, borderRadius: radius.md, backgroundColor: colors.brand },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8 },
});
