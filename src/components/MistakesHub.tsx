// Practice your mistakes: how often each kind of mistake came up in the learner's own recordings, drawn as
// a ring and as tiles with one colour and icon for each kind, and, for the kind they pick, the targets to practise. A lesson is the existing practice of a target (say it,
// get it checked, repeat on other days); points and mastery follow the same evidence as everywhere else.
// Everything is counted from the saved learning profile. Nothing is called here and no recording opens.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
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

// One colour and one icon for each kind, so they can be told apart at a glance (the name is always there too).
// `text`: what is written or drawn on a colour too light for white or coloured words.
const KIND: Record<SkillCategory, { color: string; soft: string; icon: keyof typeof Ionicons.glyphMap; text?: string }> = {
  filler: { color: colors.filler, soft: colors.fillerSoft, icon: 'chatbubble-ellipses', text: colors.ink },
  tense: { color: '#1C74C9', soft: '#E3F0FC', icon: 'time' },
  preposition: { color: '#0B8481', soft: '#DFF3F2', icon: 'navigate' },
  agreement: { color: '#D32F32', soft: '#FDE8E8', icon: 'link' },
  article: { color: '#8A5A44', soft: '#F3EAE6', icon: 'text' },
  structure: { color: '#47606B', soft: '#E8EEF0', icon: 'git-merge' },
  vocabulary: { color: '#16894A', soft: '#E2F5EA', icon: 'book' },
  expression: { color: '#B01E63', soft: '#FBE6F0', icon: 'sparkles' },
  clarity: { color: '#00798A', soft: '#DEF3F6', icon: 'eye' },
  other: { color: '#5E6480', soft: '#ECEDF3', icon: 'construct' },
};
const kindOf = (c: SkillCategory) => KIND[c] || KIND.other;

/** The share of each kind, as one ring with the total in the middle. */
function Ring({ groups, total, label }: { groups: Group[]; total: number; label: string }) {
  const r = 62;
  const round = 2 * Math.PI * r;
  const gap = groups.length > 1 ? 3 : 0;
  return (
    <View style={styles.ring}>
      <Svg width={164} height={164} viewBox="0 0 164 164">
        <Circle cx={82} cy={82} r={r} stroke={colors.cardMuted} strokeWidth={20} fill="none" />
        {total ? groups.map((g, k) => {
          const before = groups.slice(0, k).reduce((a, x) => a + x.times, 0);
          const length = Math.max(0, (g.times / total) * round - gap);
          return (
            <Circle
              key={g.category} cx={82} cy={82} r={r} fill="none" stroke={kindOf(g.category).color} strokeWidth={20}
              strokeDasharray={`${length} ${round - length}`} strokeDashoffset={-(before / total) * round} transform="rotate(-90 82 82)"
            />
          );
        }) : null}
      </Svg>
      <View style={styles.middle}>
        <T w="extrabold" size={32} style={{ lineHeight: 38 }}>{total}</T>
        <T size={12} color={colors.inkSoft}>{label}</T>
      </View>
    </View>
  );
}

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
  const total = groups.reduce((a, g) => a + g.times, 0);
  const start = (g: Group, from = 0) => {
    tap();
    const rest = g.skills.slice(from + 1).concat(g.skills.slice(0, from));
    router.push({ pathname: '/skill', params: { id: g.skills[from].id, ...(rest.length ? { queue: rest.slice(0, 8).map((q) => q.id).join('|') } : null) } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.head, { paddingTop: insets.top + 12 }, { backgroundColor: colors.brand }]}>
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
        </View>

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
              <View style={[styles.card, { marginTop: 12 }]}>
                <Ring groups={groups} total={total} label={t('mistakes')} />
              </View>
              <View style={styles.tiles}>
                {groups.map((g) => {
                  const on = g.category === open.category;
                  const look = kindOf(g.category);
                  const share = total ? Math.round((g.times / total) * 100) : 0;
                  return (
                    <Pressable key={g.category} onPress={() => { tap(); setPicked(g.category); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${categoryName(g.category)}: ${(g.times === 1 ? t('1 time') : t('{n} times', { n: g.times }))}`} style={[styles.tile, on && { borderColor: look.color, backgroundColor: look.soft }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View style={[styles.kindIcon, { backgroundColor: look.color }]}><Ionicons name={look.icon} size={18} color={look.text || colors.white} /></View>
                        <T w="bold" size={13} color={look.text || look.color}>{share}%</T>
                      </View>
                      <T w="semibold" size={14} numberOfLines={2} style={{ marginTop: 10, lineHeight: 19 }}>{categoryName(g.category)}</T>
                      <T size={12} color={colors.inkSoft}>{(g.times === 1 ? t('1 time') : t('{n} times', { n: g.times }))}</T>
                      <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(6, share)}%`, backgroundColor: look.color }]} /></View>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
                  <Ionicons name={kindOf(open.category).icon} size={19} color={kindOf(open.category).color} />
                  <T w="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{categoryName(open.category)}</T>
                </View>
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
  ring: { alignSelf: 'center', width: 164, height: 164, alignItems: 'center', justifyContent: 'center' },
  middle: { position: 'absolute', alignItems: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  tile: { flexBasis: '46%', flexGrow: 1, minWidth: 0, backgroundColor: colors.card, borderRadius: radius.lg, padding: 12, borderWidth: 2, borderColor: 'transparent', ...shadow },
  kindIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.cardMuted, marginTop: 8, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
