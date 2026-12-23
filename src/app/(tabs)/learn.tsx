// The Practice tab: the score, three ways to practise (a meeting, a presentation, your own mistakes), and
// under them the learner's own recurring mistakes, turned into exercises.
// Everything shown comes from saved sessions and saved answers. Nothing is loaded from the network
// here, and no recording is opened until its play button is tapped.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Screen, SectionTitle, T, tap } from '@/components/ui';
import { SkillCard, SkillRow } from '@/components/SkillCard';
import { CoachPlan } from '@/components/CoachPlan';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { board, statusOf, whyNext } from '@/lib/skills';
import { scoreOf, type League, type Score } from '@/lib/score';
import { skillTitle } from '@/lib/skillText';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import type { Skill } from '@/lib/types';

export default function Learn() {
  const router = useRouter();
  const { learning, sessions } = useStore();
  const { target } = usePracticeLanguage();
  const { t } = useT();
  // "Now" moves on each time the tab is opened, so reviews that became due show up.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); }, []));
  const b = useMemo(() => board(learning, target, now), [learning, target, now]);
  const score = useMemo(() => scoreOf(learning, statusOf, target), [learning, target]);

  const open = (s: Skill, queue: Skill[] = []) => router.push({ pathname: '/skill', params: { id: s.id, ...(queue.length ? { queue: queue.map((q) => q.id).join('|') } : null) } });
  const why = b.next ? whyNext(b.next, now) : null;

  const toLearn = b.total - b.mastered.length;
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Practice')}</T>
        <T size={14} color={colors.inkSoft}>{t('Your own mistakes, turned into practice.')}</T>
        <ScoreCard score={score} />

        {/* Three ways to practise. Each opens its own screen; nothing starts until something is tapped there. */}
        <WayCard
          look="dark" icon="videocam" title={t('Practice your meeting')} sub={t('Rehearse a real meeting with an AI colleague before you walk in.')}
          onPress={() => router.push('/meeting')}
        />
        <WayCard
          look="violet" icon="easel" title={t('Practice your presentation')} sub={t('Be more confident in your next presentation.')}
          onPress={() => router.push('/present')}
        />
        <WayCard
          look="red" icon="flash" title={t('Practice your mistakes')}
          sub={toLearn ? (toLearn === 1 ? t('1 mistake of yours to work on') : t('{n} mistakes of yours to work on', { n: toLearn })) : t('Your most frequent mistakes, turned into short lessons.')}
          onPress={() => router.push('/mistakes')}
        />

        {b.total === 0 ? (
          <View style={styles.empty}>
            <T w="semibold" size={15} style={{ textAlign: 'center' }}>{t('Your practice starts with your voice')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>
              {t('Record a few speaking sessions. Lango finds the mistakes that keep coming back and builds your practice from them.')}
            </T>
            <Button label={t('Record a practice')} icon="mic" variant="secondary" onPress={() => router.push('/practice')} style={{ marginTop: 14, alignSelf: 'stretch' }} />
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

            {b.next && why ? (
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

            {b.improving.length ? (
              <>
                <SectionTitle>{t('Improving skills')}</SectionTitle>
                {b.improving.slice(0, 6).map((s) => <SkillRow key={s.id} skill={s} now={now} onPress={() => open(s)} />)}
              </>
            ) : null}

            {b.mastered.length ? (
              <>
                <SectionTitle>{t('Mastered skills')}</SectionTitle>
                {b.mastered.slice(0, 6).map((s) => <SkillRow key={s.id} skill={s} now={now} onPress={() => open(s)} />)}
              </>
            ) : null}

            {sessions.length ? <CoachPlan /> : null}

            <SectionTitle>{t('More ways to practice')}</SectionTitle>
            <MoreRow icon="ribbon" color={colors.gold} title={t('Learning records')} sub={t('Everything you practiced, and how you sounded before and after')} onPress={() => router.push('/records')} />
            <MoreRow icon="trophy" color={colors.violet1} title={t('Practice library')} sub={t('Paragraphs you mastered, with your before and after recordings')} onPress={() => router.push('/library')} />
          </>
        )}
        {/* The live coach lives here now: a conversation is practice too. */}
        <MoreRow icon="chatbubbles" color={colors.brand} title={t('Talk with the live coach')} sub={t('Have a spoken conversation and get corrected as you go.')} onPress={() => router.navigate({ pathname: '/talk', params: { scene: '' } })} />
      </ScrollView>
    </Screen>
  );
}

const MEDAL: Record<League, [string, string]> = {
  Bronze: ['#E0A070', '#B8743E'],
  Silver: ['#D5DAE4', '#98A0B3'],
  Gold: ['#FFD95A', '#E8A800'],
  Platinum: ['#B9ECEF', '#5FB9C2'],
  Diamond: ['#9FB0FF', '#5B6FE6'],
};

/** The score: the league, the points and how far the next league is. Counted from real practice only. */
function ScoreCard({ score }: { score: Score }) {
  const { t } = useT();
  const label = `${t(score.league)}. ${t('{n} points', { n: score.points })}`;
  return (
    <View style={styles.score} accessible accessibilityLabel={label}>
      <LinearGradient colors={MEDAL[score.league]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.medal}>
        <Ionicons name="trophy" size={24} color={colors.white} />
      </LinearGradient>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <T w="bold" size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{t(score.league)}</T>
          <T w="bold" size={15} color={colors.brand} numberOfLines={1}>{t('{n} points', { n: score.points })}</T>
        </View>
        <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(score.points ? 4 : 0, Math.round(score.progress * 100))}%` }]} /></View>
        <T size={12} color={colors.inkSoft} style={{ marginTop: 5 }}>
          {score.next ? t('{n} points to {league}', { n: score.toNext, league: t(score.next) }) : t('The top league.')}
        </T>
        <T size={12} color={colors.inkFaint} style={{ marginTop: 2 }}>{t('10 points for each sentence you get right, 50 more while a mistake stays mastered.')}</T>
      </View>
    </View>
  );
}

const WAY = {
  dark: { colors: ['#0E1020', '#23284A'] as const, tile: 'rgba(255,255,255,0.12)' },
  violet: { colors: [colors.violet1, colors.violet2] as const, tile: 'rgba(255,255,255,0.2)' },
  red: { colors: ['#F4477A', colors.brand, '#D61F52'] as const, tile: 'rgba(255,255,255,0.2)' },
};

/** One way to practise, as a large card. The dark one carries a row of faces, like a meeting about to start. */
function WayCard({ look, icon, title, sub, onPress }: { look: keyof typeof WAY; icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void }) {
  const w = WAY[look];
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={({ pressed }) => ({ marginTop: 12, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <LinearGradient colors={w.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.way}>
        <View style={[styles.wayIcon, { backgroundColor: w.tile }]}><Ionicons name={icon} size={24} color={colors.white} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={18} color={colors.white} style={{ lineHeight: 24 }}>{title}</T>
          <T size={13} color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>{sub}</T>
          {look === 'dark' ? (
            <View style={styles.faces}>
              {['#EC2D5E', '#6A7DEB', '#22B55E', '#F5A623'].map((c, k) => (
                <View key={c} style={[styles.face, { backgroundColor: c, marginStart: k ? -8 : 0 }]}><Ionicons name="person" size={12} color={colors.white} /></View>
              ))}
            </View>
          ) : null}
        </View>
        <Ionicons name={dirIcon('chevron-forward')} size={20} color="rgba(255,255,255,0.9)" />
      </LinearGradient>
    </Pressable>
  );
}

function MoreRow({ icon, color, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; color: string; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.records, { marginTop: 10, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={title}>
      <Ionicons name={icon} size={20} color={color} />
      <View style={{ flex: 1 }}>
        <T w="semibold" size={15}>{title}</T>
        <T size={13} color={colors.inkSoft}>{sub}</T>
      </View>
      <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', marginTop: 18, backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, ...shadow },
  score: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  medal: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.cardMuted, marginTop: 8, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.brand },
  way: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.xl, padding: 18, minHeight: 104 },
  wayIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  faces: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  face: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#1A1E3A' },
  hero: { borderRadius: radius.xl, padding: 20, marginTop: 16 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 22, backgroundColor: colors.white },
  next: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  nextIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  records: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginTop: 22, ...shadow },
});
