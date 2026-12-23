// Home: the starting point. A first-time learner sees one message and one action (start your first
// recording). After that: the main action, one next step, the last session and a compact view of progress.
// Top areas, the coach plan and the records links live in Practice, so Home stays focused.
// Everything is read from saved data (sessions and the learning profile) and memoised; nothing here
// calls the network or opens a recording.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Card, Screen, SectionTitle, T, fmtDate, fmtDay, fmtTime, tap } from '@/components/ui';
import { LiveCoachCard } from '@/components/LiveCoachCard';
import { Avatar } from '@/components/Avatar';
import { FadeIn } from '@/components/FadeIn';
import { NextPractice } from '@/components/NextPractice';
import { WeekRings } from '@/components/WeekRings';
import { ownSessions, useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { board, whyNext } from '@/lib/skills';
import { weekly } from '@/lib/insights';
import { biggestImprovement, dayDetail, dayStart, todaysWin, weekDays } from '@/lib/home';
import { weekCard } from '@/lib/week';
import { skillTitle } from '@/lib/skillText';
import { targetName } from '@/lib/target';
import { colors, radius, shadow, space } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { dayLetter, dirIcon, startSpace } from '@/lib/i18n';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}


export default function Home() {
  const router = useRouter();
  const { profile, sessions: all, mastery, learning } = useStore();
  const { target } = usePracticeLanguage();
  const { t } = useT();
  // "Now" moves on each time Home is opened, so today and this week are always current.
  const [now, setNow] = useState(() => Date.now());
  // Only a new day changes it, so switching back to Home does not recompute everything.
  useFocusEffect(useCallback(() => { setNow((p) => (dayStart(p) === dayStart(Date.now()) ? p : Date.now())); }, []));

  const sessions = useMemo(() => ownSessions(all), [all]);
  const week = useMemo(() => weekly(all, mastery, now), [all, mastery, now]);
  const days = useMemo(() => weekDays(all, learning, now), [all, learning, now]);
  // The last seven days next to the seven before, counted once per change of the saved data.
  const card = useMemo(() => weekCard(all, learning, now), [all, learning, now]);
  const b = useMemo(() => board(learning, target, now), [learning, target, now]);
  const win = useMemo(() => todaysWin(all, learning, week.fillersPer100, now), [all, learning, week, now]);
  const best = useMemo(() => biggestImprovement(learning, target, week, now), [learning, target, week, now]);
  const [picked, setPicked] = useState<number | null>(null);
  const dayIdx = picked ?? Math.max(0, days.findIndex((d) => d.isToday));
  const day = days[dayIdx];
  const detail = useMemo(() => (day ? dayDetail(all, learning, day.start) : null), [all, learning, day]);
  const maxWords = Math.max(1, ...days.map((d) => d.words));
  const why = b.next ? whyNext(b.next, now) : null;
  const firstName = (profile?.name || '').trim().split(/\s+/)[0] || t('there');
  const open = (id: string) => router.push({ pathname: '/skill', params: { id } });

  const latest = sessions[0];
  const latestFix = latest ? latest.analysis.grammar.find((g) => g.quote && g.fix) : undefined;
  const goalLine = GOAL_LINE[profile?.goal || 'casual'] || GOAL_LINE.casual;
  const yourWeek = <WeekRings rings={card.rings} days={card.days} started={card.started} hasBefore={card.hasBefore} onOpen={() => router.push('/weekly')} />;

  const header = (
    <FadeIn style={styles.header}>
      <Pressable onPress={() => { tap(); router.navigate('/profile'); }} accessibilityRole="button" accessibilityLabel={t('Profile')} hitSlop={6} style={styles.avatarRing}>
        <Avatar name={profile?.name} photo={profile?.photo} size={48} />
      </Pressable>
      <View style={[{ flex: 1, minWidth: 0 }, startSpace(12)]}>
        <T w="medium" size={13} color={colors.inkSoft} numberOfLines={1} style={{ letterSpacing: 0.2 }}>{t(greeting())}</T>
        <T w="bold" size={24} numberOfLines={1} style={{ lineHeight: 31, marginTop: -1 }}>{firstName}</T>
      </View>
      {/* Settings: small and quiet next to the bell. The touch area is 44 points; the picture is smaller. */}
      <Pressable onPress={() => { tap(); router.navigate('/profile'); }} style={styles.gearBtn} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('Settings')}>
        <Ionicons name="settings-outline" size={19} color={colors.inkSoft} />
      </Pressable>
      <Pressable onPress={() => { tap(); router.push('/notifications'); }} style={styles.iconBtn} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('Notifications')}>
        <Ionicons name="notifications-outline" size={20} color={colors.ink} />
      </Pressable>
    </FadeIn>
  );

  // First visit: one message, one action. Everything else appears once there is something to show.
  if (sessions.length === 0) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
          {header}
          <FadeIn delay={60}>
            <T w="extrabold" size={34} style={{ marginTop: space.xxl, lineHeight: 42 }} accessibilityRole="header">{t('Welcome to Lango.')}</T>
            <T size={17} color={colors.inkSoft} style={{ marginTop: 6, lineHeight: 25 }}>{t('Every conversation is an opportunity to improve.')}</T>
          </FadeIn>
          <FadeIn delay={120}>
            <View style={styles.goalNote}>
              <Ionicons name="sparkles" size={18} color={colors.violet1} />
              {/* Santa's own words for this person when they talked with him; otherwise the goal they picked. */}
              <T w="medium" size={15} style={{ flex: 1 }}>{profile?.santa?.focus || t(goalLine)}</T>
            </View>
          </FadeIn>
          {/* The main idea first: the Live Coach. Recording one conversation yourself is the second way. */}
          <FadeIn delay={150}><View style={{ marginTop: space.lg }}><LiveCoachCard /></View></FadeIn>
          <FadeIn delay={180}>
            <RecordCta second title={t('Start your first recording')} sub={t('Talk about anything for 30 seconds. Lango will show you one thing you did well and one thing to improve.')} onPress={() => router.push('/practice')} big />
          </FadeIn>
          {/* The week, empty for now: it says so and promises nothing. Under the one action, so that stays first. */}
          <FadeIn delay={210}>{yourWeek}</FadeIn>
          <FadeIn delay={240}>
            <SectionTitle right={<Pressable onPress={() => { tap(); router.push('/intro'); }} hitSlop={8} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{t('See how it works')}</T></Pressable>}>{t('How Lango works')}</SectionTitle>
            <View style={styles.steps}>
              <StepTile n={1} icon="mic" label={t('Record your voice')} />
              <StepTile n={2} icon="bulb" label={t('Understand your mistakes')} />
              <StepTile n={3} icon="trending-up" label={t('Practice and improve')} />
            </View>
            <Pressable onPress={() => { tap(); router.push('/demo'); }} style={({ pressed }) => [styles.textLink, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button" accessibilityLabel={t('See a sample analysis')}>
              <Ionicons name="play-circle-outline" size={18} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>{t('Not ready to talk? See a sample analysis')}</T>
            </Pressable>
          </FadeIn>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        {header}
        <T size={14} color={colors.inkSoft} style={{ marginTop: 6 }}>{t("Welcome back. Let's see how you've improved.")}</T>

        {/* 1. The main idea, first on Home: the Live Coach. Recording one conversation yourself is the second way. */}
        <FadeIn delay={20}><View style={{ marginTop: space.lg }}><LiveCoachCard /></View></FadeIn>

        {/* Your week */}
        <FadeIn delay={30}>{yourWeek}</FadeIn>
        <FadeIn delay={40}>
          <RecordCta second title={t('Start recording')} sub={t('Speak naturally. Lango finds what to improve next.')} onPress={() => router.push('/practice')} />
        </FadeIn>

        {/* 2. One improvement suggestion */}
        {b.next && why ? (
          <>
            <SectionTitle>{t('Your next step')}</SectionTitle>
            <Pressable onPress={() => { tap(); open(b.next!.id); }} style={({ pressed }) => [styles.rowCard, { borderWidth: 1.5, borderColor: colors.brandSoft, opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
              <View style={[styles.roundIcon, { backgroundColor: colors.brandSoft }]}><Ionicons name="barbell" size={20} color={colors.brand} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={15} numberOfLines={1} content>{t('Practice: {x}', { x: skillTitle(b.next) })}</T>
                <T size={13} color={colors.inkSoft}>{t(why.text, why.vars)}</T>
              </View>
              <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
            </Pressable>
          </>
        ) : <NextPractice />}

        {/* 3. The most recent session */}
        {latest ? (
          <>
            <SectionTitle right={<Pressable onPress={() => router.navigate('/sessions')} hitSlop={8}><T w="semibold" size={14} color={colors.brand}>{t('See all')}</T></Pressable>}>{t('Your last session')}</SectionTitle>
            <Pressable onPress={() => { tap(); router.push(`/session/${latest.id}`); }} style={({ pressed }) => [styles.rowCard, { alignItems: 'flex-start', opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
              <View style={[styles.roundIcon, { backgroundColor: colors.brandSoft }]}><T w="bold" size={14} color={colors.brand}>{latest.analysis.overall.toFixed(1)}</T></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="medium" size={14} numberOfLines={2} content>{latest.transcript}</T>
                <T size={12} color={colors.inkFaint}>{fmtDate(latest.createdAt)}{latest.target && latest.target !== 'en' ? ` · ${t(targetName(latest.target))}` : ''}</T>
                {latestFix ? (
                  <View style={styles.fixLine}>
                    <Ionicons name="alert-circle" size={14} color={colors.grammar} />
                    <T size={13} color={colors.inkSoft} style={{ flex: 1 }} numberOfLines={1} content>{latestFix.quote} → {latestFix.fix}</T>
                  </View>
                ) : null}
              </View>
            </Pressable>
          </>
        ) : null}

        {/* 4. Compact progress: today's win, then the week */}
        <SectionTitle>{t('Your progress')}</SectionTitle>
        <Pressable onPress={() => { tap(); router.push('/weekly'); }} accessibilityRole="button" accessibilityLabel={t(win.text, win.vars)}>
          <LinearGradient colors={[colors.violet1, colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.win}>
            <View style={styles.winTop}>
              <View style={styles.winIcon}><Ionicons name={win.icon} size={18} color={colors.white} /></View>
              <T w="medium" size={15} color={colors.white} style={[{ flex: 1 }, startSpace(10)]}>{t(win.text, win.vars)}</T>
            </View>
          </LinearGradient>
        </Pressable>
        <Card style={{ marginTop: space.md }}>
          <View style={styles.bars}>
            {days.map((d, i) => {
              const sel = i === dayIdx;
              return (
                <Pressable key={d.start} onPress={() => { tap(); setPicked(i); }} style={styles.barCol} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={`${dayLetter(d.day)}: ${t('{n} words', { n: d.words })}`}>
                  <View style={[styles.barTrack, sel && { backgroundColor: colors.brandSoft }]}>
                    {d.words > 0 ? (
                      <LinearGradient colors={sel ? ['#F4477A', colors.brand] : [colors.violet2, colors.violet1]} style={{ width: '100%', height: `${Math.max(8, (d.words / maxWords) * 100)}%`, borderRadius: 10 }} />
                    ) : d.practiced > 0 ? <View style={styles.practiceDot} /> : null}
                  </View>
                  <T w={sel || d.isToday ? 'bold' : 'medium'} size={12} color={sel ? colors.brand : d.future ? colors.line : colors.inkFaint} style={{ marginTop: 6 }}>{dayLetter(d.day)}</T>
                </Pressable>
              );
            })}
          </View>
          {day ? (
            <View style={styles.dayBox}>
              <Pressable onPress={() => { tap(); router.push({ pathname: '/daily', params: { day: String(day.start) } }); }} disabled={day.future} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} accessibilityRole="button">
                <T w="semibold" size={13} color={colors.inkSoft}>{day.isToday ? t('Today') : fmtDay(day.start)}</T>
                {!day.future ? <T w="semibold" size={12} color={colors.brand}>{t('Daily report')}</T> : null}
              </Pressable>
              {day.sessions || day.practiced ? (
                <>
                  <View style={styles.dayStats}>
                    <DayStat icon="chatbubble-outline" value={String(day.words)} label={t('words')} />
                    <DayStat icon="time-outline" value={day.seconds ? fmtTime(day.seconds) : '-'} label={t('speaking')} />
                    <DayStat icon="mic-outline" value={String(day.sessions)} label={t(day.sessions === 1 ? 'session' : 'sessions')} />
                    <DayStat icon="barbell-outline" value={day.practiced ? `${day.practicedRight}/${day.practiced}` : '0'} label={t('practice')} />
                  </View>
                  {detail?.improved.length ? detail.improved.map((s) => (
                    <View key={s.id} style={styles.dayLine}>
                      <Ionicons name="checkmark-circle" size={15} color={colors.good} />
                      <T size={13} style={{ flex: 1 }} numberOfLines={1} content>{skillTitle(s)}</T>
                    </View>
                  )) : null}
                  {detail?.fixes.map((f, i) => (
                    <Pressable key={i} onPress={() => { tap(); router.push(`/session/${f.sessionId}`); }} style={styles.dayLine} accessibilityRole="button">
                      <Ionicons name="alert-circle" size={15} color={colors.grammar} />
                      <T size={13} color={colors.inkSoft} style={{ flex: 1 }} numberOfLines={1} content>{f.quote} → {f.fix}</T>
                    </Pressable>
                  ))}
                </>
              ) : (
                <T size={13} color={colors.inkFaint} style={{ marginTop: 4 }}>{t(day.future ? 'Still to come.' : 'No speaking on this day.')}</T>
              )}
            </View>
          ) : null}
        </Card>
        <Pressable onPress={() => { tap(); router.push('/weekly'); }} style={({ pressed }) => [styles.rowCard, { marginTop: space.md, opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Your weekly report')}>
          <View style={[styles.roundIcon, { backgroundColor: colors.vocabSoft }]}><Ionicons name="stats-chart" size={18} color={colors.violet1} /></View>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={15}>{t('Your weekly report')}</T>
            <T size={12} color={colors.inkFaint}>{t('{n} sessions on {d} days', { n: week.sessions, d: week.days })}{best ? ` · ${t(best.text, best.vars)}` : ''}</T>
          </View>
          <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

/** What Lango will focus on, from the goal picked during setup. */
const GOAL_LINE: Record<string, string> = {
  casual: "Let's help you sound natural and relaxed in everyday conversations.",
  professional: "Let's work on expressing your ideas clearly and confidently at work.",
  academic: "Let's work on explaining your ideas clearly in class and in discussions.",
  presentation: "Let's work on presenting your ideas with confidence.",
};

function RecordCta({ title, sub, onPress, big, second }: { title: string; sub: string; onPress: () => void; big?: boolean; second?: boolean }) {
  // Under the Live Coach card it is the second way in: a plain white card, so the two do not compete.
  if (second) {
    return (
      <Pressable onPress={() => { tap('medium'); onPress(); }} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.cta, styles.ctaSecond, { opacity: pressed ? 0.9 : 1 }]}>
        <View style={[styles.ctaMic, { backgroundColor: colors.brandSoft }]}><Ionicons name="mic" size={24} color={colors.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={16} style={{ lineHeight: 22 }}>{title}</T>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{sub}</T>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => { tap('medium'); onPress(); }} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <LinearGradient colors={['#F4477A', colors.brand, '#D61F52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.cta, big && styles.ctaBig]}>
        <View style={[styles.ctaMic, big && styles.ctaMicBig]}><Ionicons name="mic" size={big ? 34 : 26} color={colors.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={big ? 21 : 18} color={colors.white} style={{ lineHeight: big ? 28 : 24 }}>{title}</T>
          <T size={13} color="rgba(255,255,255,0.9)" style={{ marginTop: 2 }}>{sub}</T>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function StepTile({ n, icon, label }: { n: number; icon: keyof typeof Ionicons.glyphMap; label: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepIcon}><Ionicons name={icon} size={18} color={colors.brand} /></View>
      <T w="semibold" size={11} color={colors.inkFaint} style={{ marginTop: 6 }}>{n}</T>
      <T w="semibold" size={13} style={{ textAlign: 'center' }}>{label}</T>
    </View>
  );
}

function DayStat({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Ionicons name={icon} size={16} color={colors.inkSoft} />
      <T w="bold" size={15} style={{ marginTop: 2 }} numberOfLines={1}>{value}</T>
      <T size={11} color={colors.inkFaint} numberOfLines={1}>{label}</T>
    </View>
  );
}



const styles = StyleSheet.create({
  page: { padding: space.xl, paddingBottom: space.xxxl, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, ...shadow },
  gearBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginEnd: 2 },
  avatarRing: { padding: 2.5, borderRadius: 30, borderWidth: 2, borderColor: 'rgba(236,45,94,0.38)', backgroundColor: colors.card },
  win: { borderRadius: radius.xl, padding: space.lg },
  winTop: { flexDirection: 'row', alignItems: 'center' },
  winIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  winBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: space.lg, paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.white },
  bars: { flexDirection: 'row', height: 132 },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: { width: 22, flex: 1, borderRadius: 10, backgroundColor: colors.cardMuted, justifyContent: 'flex-end', alignItems: 'center', overflow: 'hidden' },
  practiceDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.good, marginBottom: 6 },
  dayBox: { marginTop: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  dayStats: { flexDirection: 'row', marginTop: space.sm, marginBottom: space.xs },
  dayLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  report: { marginTop: space.lg, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, borderWidth: 1.5, borderColor: colors.vocabSoft, ...shadow },
  reportGrid: { marginTop: space.md, gap: 8 },
  reportLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  best: { marginTop: space.lg, borderWidth: 1.5, borderColor: colors.goodSoft },
  roundIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  goalNote: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: space.xl, backgroundColor: colors.vocabSoft, borderRadius: radius.md, padding: 14 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: space.lg, borderRadius: radius.xl, padding: space.xl, ...shadow },
  ctaSecond: { backgroundColor: colors.card, marginTop: 12 },
  ctaBig: { paddingVertical: 26 },
  ctaMic: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  ctaMicBig: { width: 64, height: 64, borderRadius: 32 },
  steps: { flexDirection: 'row', gap: space.sm },
  step: { flex: 1, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 6, ...shadow },
  stepIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  textLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.xl, paddingVertical: 8 },
  fixLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  links: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  link: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 10, ...shadow },
});
