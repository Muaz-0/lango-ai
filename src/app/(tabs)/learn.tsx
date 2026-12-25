// LevelWatch reports the score to levelNews while Practice is the page on screen; it draws nothing.
// The Practice tab: the level as a medal at the top, one big card for today's practice (the learner's own
// mistakes), smaller cards for rehearsing a meeting, a presentation or a described conversation, and under
// them the learner's own recurring mistakes, turned into exercises.
// Everything shown comes from saved sessions and saved answers. Nothing is loaded from the network
// here, and no recording is opened until its play button is tapped.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, usePathname, useRouter } from 'expo-router';
import { Button, Collapse, Screen, SectionTitle, T, tap } from '@/components/ui';
import { SkillCard, SkillRow } from '@/components/SkillCard';
import { CoachPlan } from '@/components/CoachPlan';
import { PlanCard } from '@/components/PlanCard';
import { SectionGuideButton } from '@/components/SectionGuide';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { board, statusOf, whyNext } from '@/lib/skills';
import { LevelChip } from '@/components/LevelChip';
import { LevelSheet, LevelUp } from '@/components/LevelSheet';
import { closeLevelUp, levelNews, look, onLevelNews } from '@/lib/levelNews';
import { POINTS_RIGHT, scoreOf, type League } from '@/lib/score';
import { useLiveCoach } from '@/lib/liveCoach';
import { skillTitle } from '@/lib/skillText';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon, ltr } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import type { Skill } from '@/lib/types';

/** Follows the address so that Practice itself does not draw again on every page change in the app. */
function LevelWatch({ target, points, league }: { target: string; points: number; league: League }) {
  const here = usePathname() === '/learn';
  useEffect(() => { if (here) look(target, points, league); }, [here, target, points, league]);
  return null;
}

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

  // Points earned since the page was last seen and the level just reached (levelNews), and whether the levels are
  // open. The score is reported only while Practice itself is the page on screen: the tab stays mounted under a
  // practice screen, and what was earned there is celebrated when the learner is back here to see it.
  const news = useSyncExternalStore(onLevelNews, levelNews, levelNews);
  const [levels, setLevels] = useState(false);
  // The level-up screen covers the whole phone, so it waits while the Live Coach is on: its sign stays in sight.
  const live = useLiveCoach();
  const narrow = useWindowDimensions().width < 360;

  const open = (s: Skill, queue: Skill[] = []) => router.push({ pathname: '/skill', params: { id: s.id, ...(queue.length ? { queue: queue.map((q) => q.id).join('|') } : null) } });
  const why = b.next ? whyNext(b.next, now) : null;
  // The suggestion is left out when today's weak spots already include it, so nothing shows twice.
  const nextIsNew = Boolean(b.next && !b.today.some((s) => s.id === b.next!.id));

  const toLearn = b.total - b.mastered.length;
  // The first of today's mistakes that has both sides: the words said and the right ones.
  const first = b.today.find((s) => s.before && s.after && !s.label) ?? null;
  const long = Boolean(first && Math.max(first.before.length, first.after.length) > 9);
  const heroTitle = toLearn ? (toLearn === 1 ? t('1 of your mistakes is waiting') : t('{n} of your mistakes are waiting', { n: toLearn })) : t('Practice your mistakes');
  return (
    <Screen>
      <LevelWatch target={target} points={score.points} league={score.league} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 2 }}>
          <T w="bold" size={narrow ? 22 : 27} style={{ flex: 1, minWidth: 0, lineHeight: 34 }} accessibilityRole="header">{t('Practice')}</T>
          <LevelChip score={score} gained={news.gained} burst={news.burst} onPress={() => setLevels(true)} />
          <SectionGuideButton section="practice" />
        </View>
        {/* The nearest goal, always in sight. */}
        <T size={14} color={colors.inkSoft}>{score.next ? t('{n} points to {league}', { n: score.toNext, league: t(score.next) }) : t('This is the top level.')}</T>

        {/* One big card first: the learner's own mistakes. Then the smaller ways to rehearse. Nothing starts
            until something is tapped. */}
        <Pressable onPress={() => { tap(); router.push('/mistakes'); }} accessibilityRole="button" accessibilityLabel={`${heroTitle}. ${t('Start')}`} style={({ pressed }) => ({ marginTop: 14, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
          <View style={styles.today}>
            <View style={styles.todayLight} />
            <View style={styles.tag}><T w="bold" size={12} color={colors.white}>{t("Today's practice")}</T></View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="bold" size={22} color={colors.white} style={{ lineHeight: 29 }}>{heroTitle}</T>
                <T size={13} color={colors.white} style={{ marginTop: 4 }}>{toLearn ? t('Your own mistakes, turned into practice.') : t('Your most frequent mistakes, turned into short lessons.')}</T>
              </View>
              {/* A small card from the pile: the learner's own first mistake (the words said, then the right ones;
                  a longer phrase gets a wider card, smaller letters and two lines each), or the name of the habit when it has one. Never an invented
                  one. Left out on the narrowest phones, where the words need the room. */}
              {narrow ? null : (
                <View style={[styles.pile, long ? { width: 116 } : null]}>
                  <View style={styles.pileBack} />
                  <View style={styles.pileCard}>
                    {first ? (
                      <>
                        <T w="semibold" size={long ? 11 : 13} color="#A8201F" numberOfLines={2} style={{ textAlign: 'center', textDecorationLine: 'line-through' }} content>{ltr(first.before)}</T>
                        <T w="bold" size={long ? 11 : 15} color="#146C3A" numberOfLines={2} style={{ textAlign: 'center' }} content>{ltr(first.after)}</T>
                      </>
                    ) : b.today[0] ? (
                      <T w="bold" size={13} numberOfLines={3} style={{ textAlign: 'center' }} content>{skillTitle(b.today[0])}</T>
                    ) : <Ionicons name="flash" size={30} color={colors.brand} />}
                  </View>
                </View>
              )}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 14 }}>
              <View style={styles.start}>
                <Ionicons name={dirIcon('play')} size={14} color={START_INK} />
                <T w="bold" size={15} color={START_INK}>{t('Start')}</T>
              </View>
              <T w="semibold" size={12} color={colors.white} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130, minWidth: 0 }}>{t('+{n} points for each sentence you say right', { n: POINTS_RIGHT })}</T>
            </View>
          </View>
        </Pressable>
        <PlanCard target={target} now={now} />

        <T w="bold" size={12} color={colors.inkSoft} style={{ marginTop: 20, letterSpacing: 0.6 }}>{t('Rehearse a real moment')}</T>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
          <Tile look="dark" title={t('Meeting')} sub={t('An interview or a call, with an AI on the other side')} onPress={() => router.push('/meeting')} />
          <Tile look="blue" title={t('Presentation')} sub={t('Present with more confidence.')} onPress={() => router.push('/present')} />
        </View>
        <Pressable onPress={() => { tap(); router.push('/scenario'); }} accessibilityRole="button" accessibilityLabel={`${t('Your own scenario')}. ${t('Say who you will talk to and what about')}`} style={({ pressed }) => [styles.own, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
          <View style={styles.ownLight} />
          <View style={styles.ownIcon}><Ionicons name="sparkles" size={22} color={colors.white} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={16} color={colors.white}>{t('Your own scenario')}</T>
            <T size={12} color="#EAE2FF">{t('Say who you will talk to and what about')}</T>
          </View>
          <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.white} />
        </Pressable>
        {/* Car mode: the same mistakes, by voice alone. Nothing starts here; its own screen has the Start button. */}
        <Pressable onPress={() => { tap(); router.push('/car'); }} accessibilityRole="button" accessibilityLabel={`${t('Car mode')}. ${t('Practise by voice while you drive')}`} style={({ pressed }) => [styles.own, styles.car, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
          <View style={[styles.ownLight, { backgroundColor: '#1F6B5C' }]} />
          <View style={styles.ownIcon}><Ionicons name="car-sport" size={22} color={colors.white} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={16} color={colors.white}>{t('Car mode')}</T>
            <T size={12} color="#DDF3EC">{t('Practise by voice while you drive')}</T>
          </View>
          <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.white} />
        </Pressable>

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
                <View style={styles.hero}>
                  <T w="bold" size={17}>{t("Practice today's weak spots")}</T>
                  <View style={{ marginTop: 8, gap: 4 }}>
                    {b.today.map((s) => (
                      <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Ionicons name="ellipse" size={6} color={colors.brand} />
                        <T w="medium" size={14} numberOfLines={1} style={{ flexShrink: 1 }} content>{skillTitle(s)}</T>
                      </View>
                    ))}
                  </View>
                  <View style={styles.heroBtn}>
                    <T w="semibold" size={14} color={colors.white}>{t('Start')}</T>
                    <Ionicons name={dirIcon('arrow-forward')} size={16} color={colors.white} />
                  </View>
                </View>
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

            {sessions.length ? <CoachPlan /> : null}

            <SectionTitle>{t('More ways to practice')}</SectionTitle>
            <MoreRow icon="ribbon" color={colors.gold} title={t('Learning records')} sub={t('Everything you practiced, and how you sounded before and after')} onPress={() => router.push('/records')} />
          </>
        )}
        {/* The live coach lives here now: a conversation is practice too. */}
        <MoreRow icon="chatbubbles" color={colors.brand} title={t('Talk with the live coach')} sub={t('Have a spoken conversation and get corrected as you go.')} onPress={() => router.navigate({ pathname: '/talk', params: { scene: '' } })} />
      </ScrollView>
      {levels ? <LevelSheet score={score} onClose={() => setLevels(false)} /> : null}
      {news.up && !live.on ? <LevelUp league={news.up} onClose={closeLevelUp} onHear={() => { closeLevelUp(); router.push('/records'); }} /> : null}
    </Screen>
  );
}

// The words on the white Start button: a deep red that is easy to read on white.
const START_INK = '#A3173D';

// The two small cards. Each has its own flat colour with a lighter circle in the corner; all of it is drawn by
// the phone (no image files to download). The colours are dark enough for white words.
const TILE = {
  dark: { bg: '#1D2247', light: '#34306B', sub: '#D9DBEA' },
  blue: { bg: '#2158D6', light: '#3B76F2', sub: '#E3ECFF' },
} as const;

/** A way to rehearse, as a small card. The dark one carries a row of faces, like a meeting about to start. */
function Tile({ look, title, sub, onPress }: { look: keyof typeof TILE; title: string; sub: string; onPress: () => void }) {
  const c = TILE[look];
  // On the narrowest phones the two cards are about 134 px wide: a little less padding and smaller letters keep
  // a long word such as "Presentation" whole.
  const narrow = useWindowDimensions().width < 360;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={({ pressed }) => [styles.tile, narrow ? { padding: 12 } : null, { backgroundColor: c.bg, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
      <View style={[styles.tileLight, { backgroundColor: c.light }]} />
      {look === 'dark' ? (
        <View style={{ flexDirection: 'row' }}>
          {[colors.brand, colors.accent, colors.gold].map((f, k) => <View key={f} style={[styles.face, { backgroundColor: f, borderColor: c.bg, marginStart: k ? -10 : 0 }]} />)}
        </View>
      ) : (
        <View style={styles.tileIcon}><Ionicons name="easel" size={18} color={colors.white} /></View>
      )}
      <T w="bold" size={narrow ? 15 : 17} color={colors.white} style={{ marginTop: 10 }}>{title}</T>
      <T size={12} color={c.sub} style={{ marginTop: 2 }}>{sub}</T>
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
  today: { borderRadius: radius.xl, padding: 20, backgroundColor: colors.brandDark, overflow: 'hidden' },
  todayLight: { position: 'absolute', end: -40, top: -50, width: 180, height: 180, borderRadius: 90, backgroundColor: colors.brand },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.18)' },
  pile: { width: 96, height: 104 },
  pileBack: { position: 'absolute', start: 10, end: 0, top: 8, bottom: 0, borderRadius: 16, backgroundColor: '#FBD3DE', transform: [{ rotate: '9deg' }] },
  pileCard: { position: 'absolute', start: 2, end: 8, top: 2, bottom: 6, borderRadius: 16, backgroundColor: colors.card, padding: 8, gap: 4, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-6deg' }], ...shadow },
  start: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 22, borderRadius: radius.pill, backgroundColor: colors.white },
  tile: { flex: 1, minWidth: 0, minHeight: 148, borderRadius: 24, padding: 16, overflow: 'hidden' },
  tileLight: { position: 'absolute', end: -26, bottom: -26, width: 96, height: 96, borderRadius: 48 },
  tileIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  face: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  own: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#5B2FD6', overflow: 'hidden' },
  car: { backgroundColor: '#12493F' },
  ownLight: { position: 'absolute', end: -30, top: -30, width: 110, height: 110, borderRadius: 55, backgroundColor: '#7A4DF0' },
  ownIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  hero: { borderRadius: radius.xl, padding: 18, marginTop: 16, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.brandSoft, ...shadow },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 22, backgroundColor: colors.brand },
  next: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  nextIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  records: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginTop: 22, ...shadow },
});
