// The Practice tab: the learner's own recurring mistakes, turned into exercises.
// Everything shown comes from saved sessions and saved answers. Nothing is loaded from the network
// here, and no recording is opened until its play button is tapped.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Collapse, Screen, SectionTitle, T, tap } from '@/components/ui';
import { SkillCard, SkillRow } from '@/components/SkillCard';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { board, whyNext } from '@/lib/skills';
import { skillTitle } from '@/lib/skillText';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import type { Skill } from '@/lib/types';

export default function Learn() {
  const router = useRouter();
  const { learning } = useStore();
  const { target } = usePracticeLanguage();
  const { t } = useT();
  // "Now" moves on each time the tab is opened, so reviews that became due show up.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); }, []));
  const b = useMemo(() => board(learning, target, now), [learning, target, now]);

  const open = (s: Skill, queue: Skill[] = []) => router.push({ pathname: '/skill', params: { id: s.id, ...(queue.length ? { queue: queue.map((q) => q.id).join('|') } : null) } });
  const why = b.next ? whyNext(b.next, now) : null;
  // The suggestion is left out when today's weak spots already include it, so nothing shows twice.
  const nextIsNew = Boolean(b.next && !b.today.some((s) => s.id === b.next!.id));

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Practice')}</T>
        <T size={14} color={colors.inkSoft}>{t('Your own mistakes, turned into practice.')}</T>

        {b.total === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Ionicons name="barbell" size={34} color={colors.brand} /></View>
            <T w="semibold" size={17} style={{ marginTop: 14, textAlign: 'center' }}>{t('Your practice starts with your voice')}</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>
              {t('Record a few speaking sessions. Lango finds the mistakes that keep coming back and builds your practice from them.')}
            </T>
            <Button label={t('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
          </View>
        ) : (
          <>
            {b.today.length ? (
              <Pressable onPress={() => { tap(); open(b.today[0], b.today.slice(1)); }} accessibilityRole="button" accessibilityLabel={t("Practice today's weak spots")}>
                <LinearGradient colors={[colors.violet1, colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                  <T w="bold" size={19} color={colors.white}>{t("Practice today's weak spots")}</T>
                  <T size={13} color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
                    {b.today.length === 1 ? t('1 target picked from your recordings') : t('{n} targets picked from your recordings', { n: b.today.length })}
                  </T>
                  <View style={{ marginTop: 10, gap: 4 }}>
                    {b.today.map((s) => (
                      <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="ellipse" size={6} color={colors.white} />
                        <T w="medium" size={14} color={colors.white} numberOfLines={1} style={{ flexShrink: 1 }} content>{skillTitle(s)}</T>
                      </View>
                    ))}
                  </View>
                  <View style={styles.heroBtn}>
                    <T w="semibold" size={14} color={colors.violet2}>{t('Start')}</T>
                    <Ionicons name={dirIcon('arrow-forward')} size={16} color={colors.violet2} />
                  </View>
                </LinearGradient>
              </Pressable>
            ) : null}

            {b.next && why && nextIsNew ? (
              <>
                <SectionTitle>{t('Suggested next practice')}</SectionTitle>
                <Pressable onPress={() => { tap(); open(b.next!); }} style={({ pressed }) => [styles.next, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
                  <View style={styles.nextIcon}><Ionicons name="compass" size={20} color={colors.brand} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="semibold" size={15} numberOfLines={1} content>{skillTitle(b.next)}</T>
                    <T size={13} color={colors.inkSoft}>{t(why.text, why.vars)}</T>
                  </View>
                  <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
                </Pressable>
              </>
            ) : null}

            {b.top.length ? (
              <>
                <SectionTitle>{t('Your top mistakes')}</SectionTitle>
                {b.top.map((s) => <SkillCard key={s.id} skill={s} now={now} onPress={() => open(s)} />)}
              </>
            ) : null}

            {/* Progress lists open on tap: the mistakes to work on stay at the top without a long scroll. */}
            {b.improving.length ? (
              <Collapse title={t('Improving skills')} icon="trending-up" summary={String(b.improving.length)} style={{ marginTop: 20 }}>
                {b.improving.slice(0, 6).map((s) => <SkillRow key={s.id} skill={s} now={now} onPress={() => open(s)} />)}
              </Collapse>
            ) : null}

            {b.mastered.length ? (
              <Collapse title={t('Mastered skills')} icon="ribbon-outline" summary={String(b.mastered.length)}>
                {b.mastered.slice(0, 6).map((s) => <SkillRow key={s.id} skill={s} now={now} onPress={() => open(s)} />)}
              </Collapse>
            ) : null}

            <Pressable onPress={() => { tap(); router.push('/records'); }} style={({ pressed }) => [styles.records, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
              <Ionicons name="ribbon" size={20} color={colors.gold} />
              <T w="semibold" size={15} style={{ flex: 1 }}>{t('Learning records')}</T>
              <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
            </Pressable>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 10 },
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  hero: { borderRadius: radius.xl, padding: 20, marginTop: 16 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 22, backgroundColor: colors.white },
  next: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  nextIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  records: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginTop: 22, ...shadow },
});
