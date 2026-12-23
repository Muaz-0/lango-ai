// "How can I improve?" on My performance. It names the mistakes the learner said most in the last 30 days,
// and puts the ones they choose into their training plan. Everything comes from the saved learning profile.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, T, tap } from './ui';
import { dirIcon } from '@/lib/i18n';
import { inPlan, recurring } from '@/lib/skills';
import { heardText } from './SkillCard';
import { skillTitle } from '@/lib/skillText';
import { useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import type { Skill } from '@/lib/types';

export function ImproveCard({ target, now }: { target: string; now: number }) {
  const { t } = useT();
  const router = useRouter();
  const { learning, planSkills } = useStore();
  const [shown, setShown] = useState(false);
  const top = useMemo(() => recurring(learning, target, now), [learning, target, now]);
  const [left, setLeft] = useState<Record<string, boolean>>({});
  const chosen = top.filter((s) => !left[s.id]);
  const added = chosen.length > 0 && chosen.every(inPlan);

  const practise = (list: Skill[]) => {
    planSkills(list.map((s) => s.id), true);
    router.push({ pathname: '/skill', params: { id: list[0].id, ...(list.length > 1 ? { queue: list.slice(1).map((s) => s.id).join('|'), of: String(list.length) } : null) } });
  };

  return (
    <View style={styles.card}>
      <Pressable onPress={() => { tap(); setShown(!shown); }} accessibilityRole="button" accessibilityState={{ expanded: shown }} style={styles.head}>
        <View style={styles.bulb}><Ionicons name="bulb" size={20} color={colors.white} /></View>
        <T w="bold" size={16} style={{ flex: 1, minWidth: 0 }}>{t('How can I improve?')}</T>
        <Ionicons name={shown ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkSoft} />
      </Pressable>
      {!shown ? null : !top.length ? (
        <View style={{ marginTop: 10 }}>
          <T size={14} color={colors.inkSoft}>{t('No repeated mistakes in the last 30 days. Record something and Lango looks for them.')}</T>
          <Button label={t('Record a practice')} icon="mic" variant="secondary" onPress={() => router.push('/practice')} style={{ marginTop: 12 }} />
        </View>
      ) : (
        <View style={{ marginTop: 10, gap: 8 }}>
          <T size={14} color={colors.inkSoft}>{t('You made these in the last 30 days, and they are the ones you repeat most. Practice them now, or add them to your plan?')}</T>
          {top.map((s) => {
            const on = !left[s.id];
            return (
              <Pressable key={s.id} onPress={() => { tap(); setLeft((x) => ({ ...x, [s.id]: on })); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.item, on && styles.itemOn]}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.brand : colors.inkFaint} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="semibold" size={15} content>{skillTitle(s)}</T>
                  <T size={12} color={colors.inkSoft}>{heardText(s)}</T>
                </View>
                {inPlan(s) ? <Ionicons name="bookmark" size={16} color={colors.brand} accessibilityLabel={t('In your plan')} /> : null}
              </Pressable>
            );
          })}
          {added ? (
            <Pressable onPress={() => { tap(); router.navigate('/learn'); }} accessibilityRole="button" style={styles.done}>
              <Ionicons name="checkmark-circle" size={20} color={colors.good} />
              <T w="semibold" size={14} style={{ flex: 1, minWidth: 0 }}>{t('Added to your plan. Open it in Practice.')}</T>
              <Ionicons name={dirIcon('arrow-forward')} size={16} color={colors.good} />
            </Pressable>
          ) : (
            <Button label={t('Add to my plan')} icon="bookmark" variant="secondary" disabled={!chosen.length} onPress={() => { tap('success'); planSkills(chosen.map((s) => s.id), true); }} />
          )}
          <Button label={t('Practice now')} icon="play" disabled={!chosen.length} onPress={() => practise(chosen)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  bulb: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.md, padding: 10, minHeight: 52 },
  itemOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  done: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.goodSoft, borderRadius: radius.md, padding: 12, minHeight: 48 },
});
