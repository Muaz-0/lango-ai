// Practice your mistakes: how often each kind of mistake came up in the learner's own recordings, and,
// for the kind they pick, the targets to practise. A lesson is the existing practice of a target (say it,
// get it checked, repeat on other days); points and mastery follow the same evidence as everywhere else.
// Everything is counted from the saved learning profile. Nothing is called here and no recording opens.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T, tap } from './ui';
import { SkillRow } from './SkillCard';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { priority, statusOf } from '@/lib/skills';
import { scoreOf } from '@/lib/score';
import { categoryName } from '@/lib/skillText';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import type { Skill, SkillCategory } from '@/lib/types';

type Group = { category: SkillCategory; times: number; skills: Skill[] };

export default function MistakesHub() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { learning } = useStore();
  const { target } = usePracticeLanguage();
  const [now] = useState(() => Date.now());
  const score = useMemo(() => scoreOf(learning, statusOf, target), [learning, target]);
  // Still to learn, grouped by kind, the most frequent kind first.
  const groups = useMemo(() => {
    const by = new Map<SkillCategory, Group>();
    for (const s of learning?.skills || []) {
      if (s.target !== target || statusOf(s) === 'mastered') continue;
      const g = by.get(s.category) || { category: s.category, times: 0, skills: [] };
      g.times += s.count || 0;
      g.skills.push(s);
      by.set(s.category, g);
    }
    const list = [...by.values()].sort((a, b) => b.times - a.times);
    for (const g of list) g.skills.sort((a, b) => priority(b, now) - priority(a, now));
    return list;
  }, [learning, target, now]);
  const [picked, setPicked] = useState<SkillCategory | null>(null);
  const open = groups.find((g) => g.category === picked) || groups[0] || null;
  const most = Math.max(1, groups[0]?.times || 0);
  const total = groups.reduce((a, g) => a + g.times, 0);
  const start = (g: Group, from = 0) => {
    tap();
    const rest = g.skills.slice(from + 1).concat(g.skills.slice(0, from));
    router.push({ pathname: '/skill', params: { id: g.skills[from].id, ...(rest.length ? { queue: rest.slice(0, 8).map((q) => q.id).join('|') } : null) } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={['#F4477A', colors.brand, '#D61F52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.head, { paddingTop: insets.top + 12 }]}>
          <View style={styles.inner}>
            <Pressable onPress={() => { tap(); if (router.canGoBack()) router.back(); else router.replace('/learn'); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
              <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.white} />
            </Pressable>
            <T w="extrabold" size={27} color={colors.white} style={{ marginTop: 14, lineHeight: 35 }} accessibilityRole="header">{t('Practice your mistakes')}</T>
            <T size={14} color="rgba(255,255,255,0.9)" style={{ marginTop: 4, lineHeight: 21 }}>
              {t('Pick the kind of mistake you make most. Say each one right, and it moves to your score.')}
            </T>
            <View style={styles.points}>
              <Ionicons name="trophy" size={15} color={colors.white} />
              <T w="semibold" size={13} color={colors.white}>{t(score.league)} · {t('{n} points', { n: score.points })}</T>
            </View>
          </View>
        </LinearGradient>

        <View style={[styles.inner, { padding: 20 }]}>
          {!open ? (
            <View style={styles.card}>
              <T w="semibold" size={16} style={{ textAlign: 'center' }}>{t('No mistakes to practise yet')}</T>
              <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 4 }}>
                {t('Record a conversation or turn on your Live Coach. The mistakes Lango finds in what you say appear here, counted by kind.')}
              </T>
              <Button label={t('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16 }} />
            </View>
          ) : (
            <>
              <T w="bold" size={18}>{t('Your most frequent mistakes')}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('Counted in your own recordings: {n} times in all.', { n: total })}</T>
              <View style={[styles.card, { marginTop: 12, gap: 6 }]}>
                {groups.map((g) => {
                  const on = g.category === open.category;
                  return (
                    <Pressable key={g.category} onPress={() => { tap(); setPicked(g.category); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${categoryName(g.category)}: ${t('{n} times', { n: g.times })}`} style={[styles.kind, on && styles.kindOn]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <T w="semibold" size={15} color={on ? colors.brand : colors.ink} numberOfLines={1} style={{ flexShrink: 1 }}>{categoryName(g.category)}</T>
                        <T w="bold" size={14} color={on ? colors.brand : colors.inkSoft}>{t('{n} times', { n: g.times })}</T>
                      </View>
                      <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(6, Math.round((g.times / most) * 100))}%`, backgroundColor: on ? colors.brand : colors.inkFaint }]} /></View>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 22, gap: 8 }}>
                <T w="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{categoryName(open.category)}</T>
                <T size={13} color={colors.inkSoft}>{open.skills.length === 1 ? t('1 lesson') : t('{n} lessons', { n: open.skills.length })}</T>
              </View>
              <Button label={t('Start these lessons')} icon="play" onPress={() => start(open)} style={{ marginTop: 10 }} />
              <View style={{ marginTop: 6 }}>
                {open.skills.slice(0, 12).map((s, k) => <SkillRow key={s.id} skill={s} now={now} onPress={() => start(open, k)} />)}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  head: { paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  points: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 12, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  kind: { borderRadius: radius.md, padding: 10, minHeight: 44 },
  kindOn: { backgroundColor: colors.brandSoft },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.cardMuted, marginTop: 8, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
