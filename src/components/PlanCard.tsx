// The training plan on the Practice tab: the mistakes the learner put aside, in sections. They pick the
// sections (or single mistakes) for today, then practise them one card at a time.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, T, tap } from './ui';
import { dayKey, useStore } from '@/lib/store';
import { dirIcon } from '@/lib/i18n';
import { planOf } from '@/lib/skills';
import { categoryName, skillTitle } from '@/lib/skillText';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import type { Skill, SkillCategory } from '@/lib/types';

/** Mistakes shown before "Show all", so the card never pushes the rest of Practice far away. */
const FIRST = 6;

export function PlanCard({ target, now }: { target: string; now: number }) {
  const { t } = useT();
  const router = useRouter();
  const { learning, planSkills } = useStore();
  const plan = useMemo(() => planOf(learning, target, now), [learning, target, now]);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [whole, setWhole] = useState(false);
  if (!plan.length) return null;

  const shown = whole ? plan : plan.slice(0, FIRST);
  const sections = new Map<SkillCategory, Skill[]>();
  for (const s of shown) sections.set(s.category, [...(sections.get(s.category) || []), s]);
  const chosen = shown.filter((s) => !off[s.id]);
  const today = dayKey(now);
  // Said right in practice today: counted from the saved answers.
  // A filler word has no card: a clean recording is how it is practised.
  const done = (s: Skill) => s.attempts.some((a) => a.ok && (a.via !== 'recording' || s.category === 'filler') && dayKey(a.at) === today);
  const finished = plan.filter(done).length;
  const flip = (list: Skill[], to: boolean) => { tap(); setOff((x) => ({ ...x, ...Object.fromEntries(list.map((s) => [s.id, to])) })); };
  const start = () => router.push({ pathname: '/skill', params: { id: chosen[0].id, ...(chosen.length > 1 ? { queue: chosen.slice(1).map((s) => s.id).join('|'), of: String(chosen.length) } : null) } });

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="bookmark" size={20} color={colors.brand} />
        <T w="bold" size={17} style={{ flex: 1, minWidth: 0 }} accessibilityRole="header">{t('My training plan')}</T>
        <T w="semibold" size={12} color={finished ? colors.good : colors.inkSoft}>{t('Today: {done} of {n}', { done: finished, n: plan.length })}</T>
      </View>
      {[...sections.entries()].map(([category, list]) => {
        const all = list.every((s) => !off[s.id]);
        return (
          <View key={category} style={{ marginTop: 10 }}>
            <Pressable onPress={() => flip(list, all)} accessibilityRole="checkbox" accessibilityState={{ checked: all }} aria-checked={all} style={styles.section}>
              <Ionicons name={all ? 'checkbox' : 'square-outline'} size={20} color={all ? colors.brand : colors.inkFaint} />
              <T w="bold" size={13} color={colors.inkSoft} style={{ flex: 1, minWidth: 0 }}>{categoryName(category)}</T>
              <T size={12} color={colors.inkFaint}>{list.length}</T>
            </Pressable>
            {list.map((s) => {
              const on = !off[s.id];
              return (
                <View key={s.id} style={[styles.item, on && styles.itemOn]}>
                  <Pressable onPress={() => flip([s], on)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} style={styles.pick}>
                    <Ionicons name={done(s) ? 'checkmark-circle' : on ? 'ellipse' : 'ellipse-outline'} size={done(s) ? 20 : 12} color={done(s) ? colors.good : on ? colors.brand : colors.inkFaint} />
                    <T w="semibold" size={14} style={{ flex: 1, minWidth: 0 }} content>{skillTitle(s)}</T>
                  </Pressable>
                  <Pressable onPress={() => { tap(); planSkills([s.id], false); }} accessibilityRole="button" accessibilityLabel={t('Remove from plan')} hitSlop={6} style={styles.remove}>
                    <Ionicons name="close" size={16} color={colors.inkFaint} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        );
      })}
      {plan.length > shown.length ? (
        <Pressable onPress={() => { tap(); setWhole(true); }} accessibilityRole="button" style={styles.all}>
          <T w="semibold" size={13} color={colors.brand}>{t('Show all {n}', { n: plan.length })}</T>
          <Ionicons name={dirIcon('arrow-forward')} size={15} color={colors.brand} />
        </Pressable>
      ) : null}
      <Button label={t('Start practice ({n})', { n: chosen.length })} icon="play" disabled={!chosen.length} onPress={start} style={{ marginTop: 14 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.xl, padding: 16, marginTop: 12, borderWidth: 1.5, borderColor: colors.brandSoft, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  all: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  item: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, marginTop: 4, paddingStart: 10 },
  itemOn: { backgroundColor: colors.cardMuted },
  pick: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
