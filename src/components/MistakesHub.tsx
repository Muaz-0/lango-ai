// Practice your mistakes: how often each kind of mistake came up in the learner's own recordings, drawn as
// one slim bar and one chip for each kind (colour and icon), with the first card right under them: the kinds narrow the cards, they are never a step before them. A lesson is the existing practice of a target (say it,
// get it checked, repeat on other days); points and mastery follow the same evidence as everywhere else.
// Everything is counted from the saved learning profile. Nothing is called here and no recording opens.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T, tap } from './ui';
import { SkillRow } from './SkillCard';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { priority, statusOf } from '@/lib/skills';
import { scoreOf } from '@/lib/score';
import { categoryName, skillTitle } from '@/lib/skillText';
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
/** Dark enough to read as small text on the soft red. */
const BAD_TEXT = '#A8201F';
const kindOf = (c: SkillCategory) => KIND[c] || KIND.other;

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
  // Every mistake still to learn, the one that matters most first, whatever its kind. Filler words come last,
  // as everywhere else: they are practised differently and have no card to flip.
  const all = useMemo(() => groups.flatMap((g) => g.skills).sort((x, y) => Number(x.category === 'filler') - Number(y.category === 'filler') || priority(y, now) - priority(x, now)), [groups, now]);
  // null: every kind. The kinds are a way to narrow the list, never a step before the first card.
  const [picked, setPicked] = useState<SkillCategory | null>(null);
  const open = groups.find((g) => g.category === picked) || null;
  const list = open ? open.skills : all;
  const total = groups.reduce((a, g) => a + g.times, 0);
  const first = list[0];
  // What the learner said, for the front of the first card: their own words, never a made-up sentence.
  const said = first?.examples.find((e) => e.fix)?.quote || first?.examples[0]?.quote || '';
  // Only a mistake with a right version has a card that flips: the hint is not shown for anything else.
  const flips = !!first && first.category !== 'filler' && first.examples.some((e) => e.fix);
  // A session is at most 9 cards (this one and 8 more), and the card says so: the count is one the learner can reach.
  const MAX_MORE = 8;
  const cards = Math.min(list.length, MAX_MORE + 1);
  const start = (from = 0) => {
    tap();
    const rest = list.slice(from + 1).concat(list.slice(0, from)).slice(0, MAX_MORE);
    router.push({ pathname: '/skill', params: { id: list[from].id, ...(rest.length ? { queue: rest.map((q) => q.id).join('|'), of: String(rest.length + 1) } : null) } });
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
            <View style={styles.points}>
              <Ionicons name="trophy" size={15} color={colors.white} />
              <T w="semibold" size={13} color={colors.white}>{t(score.league)} · {t('{n} points', { n: score.points })}</T>
            </View>
          </View>
        </View>

        <View style={[styles.inner, { padding: 20 }]}>
          {!first ? (
            <View style={styles.card}>
              <T w="semibold" size={16} style={{ textAlign: 'center' }}>{t('No mistakes to practise yet')}</T>
              <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 4 }}>
                {t('Record a conversation or turn on your Live Coach. The mistakes Lango finds in what you say appear here, counted by kind.')}
              </T>
              <Button label={t('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16 }} />
            </View>
          ) : (
            <>
              {/* The numbers stay in sight, but small: one bar split by kind, and one chip for each kind that also narrows the cards. */}
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <T w="bold" size={16} style={{ flexShrink: 1 }}>{t('Your most frequent mistakes')}</T>
                <T size={12} color={colors.inkSoft}>{total === 1 ? t('1 time') : t('{n} times', { n: total })}</T>
              </View>
              <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {groups.map((g) => <View key={g.category} style={{ flexGrow: Math.max(g.times, total * 0.04), flexBasis: 0, backgroundColor: kindOf(g.category).color, opacity: open && open.category !== g.category ? 0.3 : 1 }} />)}
              </View>
              {/* One row that slides sideways: every kind is a swipe away and the card under it never moves down. */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chips}>
                {(groups.length > 1 ? [null, ...groups] : groups).map((g) => {
                  const on = groups.length === 1 || (g?.category ?? null) === (open?.category ?? null);
                  const look = g ? kindOf(g.category) : null;
                  const share = g && total ? Math.round((g.times / total) * 100) : 100;
                  const times = g ? (g.times === 1 ? t('1 time') : t('{n} times', { n: g.times })) : '';
                  return (
                    <Pressable key={g?.category ?? 'all'} onPress={() => { tap(); setPicked(g?.category ?? null); }} accessibilityRole="button" accessibilityState={{ selected: on }} aria-pressed={on} accessibilityLabel={g ? `${categoryName(g.category)}: ${times}, ${share}%` : t('All')} style={[styles.chip, on && { borderColor: look?.color ?? colors.brand, backgroundColor: look?.soft ?? colors.brandSoft }]}>
                      {look ? <View style={[styles.dot, { backgroundColor: look.color }]}><Ionicons name={look.icon} size={12} color={look.text || colors.white} /></View> : null}
                      <T w="semibold" size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{g ? categoryName(g.category) : t('All')}</T>
                      {g ? <T size={12} color={colors.inkSoft}>{times} · {share}%</T> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* The card comes right under them: one tap and the practice has begun. */}
              <Pressable onPress={() => start(0)} accessibilityRole="button" accessibilityLabel={`${t('Start practising')}. ${said ? `${said}. ` : ''}${cards === 1 ? t('1 card') : t('{n} cards', { n: cards })}`} style={({ pressed }) => [styles.card, styles.hero, { marginTop: 14, transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  {said ? <View style={styles.tag}><T w="bold" size={11} color={BAD_TEXT}>{t('YOU SAID')}</T></View> : <View />}
                  <T size={12} color={colors.inkSoft}>{cards === 1 ? t('1 card') : t('{n} cards', { n: cards })}</T>
                </View>
                <T w="bold" size={21} numberOfLines={2} style={{ marginTop: 10, lineHeight: 29 }} content>{said || skillTitle(first)}</T>
                {flips ? <T size={13} color={colors.inkSoft} numberOfLines={1} style={{ marginTop: 4 }}>{t('Flip the card to see the right way.')}</T> : null}
                <View style={styles.go}>
                  <Ionicons name="play" size={18} color={colors.white} />
                  <T w="bold" size={16} color={colors.white}>{t('Start practising')}</T>
                </View>
              </Pressable>

              <View style={{ marginTop: 14 }}>
                {/* The first one is the card above. */}
                {list.slice(1, 13).map((s, k) => <SkillRow key={s.id} skill={s} now={now} onPress={() => start(k + 1)} />)}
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
  hero: { padding: 16, borderWidth: 2, borderColor: colors.brandSoft },
  tag: { backgroundColor: colors.grammarSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, height: 52, borderRadius: radius.md, backgroundColor: colors.brand },
  chipRow: { marginHorizontal: -20, marginTop: 8, flexGrow: 0 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 2, borderColor: 'transparent' },
  bar: { flexDirection: 'row', gap: 3, height: 12, borderRadius: 6, overflow: 'hidden', marginTop: 10 },
  dot: { width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
