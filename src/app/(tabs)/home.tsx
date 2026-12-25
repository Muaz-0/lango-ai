// Home: the starting point. On top a dark panel with the greeting, one motivating line and the guide. Then
// the Live Coach (the main idea), recording one conversation yourself (the second way), the week and today
// in three numbers. After the first session: one next step, the last session and a compact view of progress.
// Top areas, the coach plan and the records links live in Practice, so Home stays focused.
// Everything is read from saved data (sessions and the learning profile) and memoised; nothing here
// calls the network or opens a recording.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Card, Logo, Screen, SectionTitle, T, fmtDate, fmtDay, fmtTime, tap } from '@/components/ui';
import { LiveCoachCard } from '@/components/LiveCoachCard';
import { MethodSlides } from '@/components/MethodSlides';
import { scoreOf } from '@/lib/score';
import { Avatar } from '@/components/Avatar';
import { FadeIn } from '@/components/FadeIn';
import { HomeWelcome } from '@/components/HomeWelcome';
import { NextPractice } from '@/components/NextPractice';
import { VoicePrompt, useVoiceOffer, useVoiceOfferPending } from '@/components/VoicePrompt';
import { WeekRings } from '@/components/WeekRings';
import { ownSessions, useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { board, statusOf, whyNext } from '@/lib/skills';
import { weekly } from '@/lib/insights';
import { dayDetail, dayStart, todayNumbers, todaysWin, weekDays, type TodayNumbers } from '@/lib/home';
import { guideTarget, openGuide, setGuideScroller } from '@/lib/guide';
import { weekCard } from '@/lib/week';
import { skillTitle } from '@/lib/skillText';
import { targetName } from '@/lib/target';
import { colors, radius, shadow, space } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { dayLetter, dirIcon, isRTL, startSpace } from '@/lib/i18n';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}


export default function Home() {
  const router = useRouter();
  const { profile, sessions: all, mastery, learning, patchProfile } = useStore();
  const { target } = usePracticeLanguage();
  const { t } = useT();
  const narrow = useWindowDimensions().width < 380;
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
  const today = useMemo(() => todayNumbers(all, now), [all, now]);
  // The guide moves this list to the part it explains. Only while Home is mounted.
  const list = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    setGuideScroller({ scrollTo: (o) => list.current?.scrollTo(o) });
    return () => setGuideScroller(null);
  }, []);
  // The guide's code is fetched on this tap. If that fails (no connection), Home says so.
  const [guideState, setGuideState] = useState<'' | 'loading' | 'failed'>('');
  // Once a load has failed, the card below stays for the next try, also while that try is loading.
  const [loadFailed, setLoadFailed] = useState(false);
  const opened = useCallback((ok: boolean) => { setGuideState(ok ? '' : 'failed'); if (!ok) setLoadFailed(true); }, []);
  const guide = () => {
    if (guideState === 'loading') return;
    tap();
    setGuideState('loading');
    openGuide().then(opened);
  };
  const skipGuide = () => { tap(); patchProfile({ guideSeen: true }); };
  // Someone new gets the tour by itself, after the welcome, with nothing to tap first. It can be closed at any
  // step. Santa saves their answers as a first session, so one session still counts as new.
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  // The voice panel comes first, after the welcome. The tour starts once it was answered.
  const voiceOffer = useVoiceOffer(profile);
  const voicePending = useVoiceOfferPending(profile);
  const newcomer = !!profile && !profile.guideSeen && sessions.length <= 1;
  const firstVisit = newcomer && welcome !== '1' && !voiceOffer && !voicePending;
  const toured = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!firstVisit || toured.current) return;
    const id = setTimeout(() => {
      toured.current = true;
      openGuide().then(opened);
    }, 700);
    return () => clearTimeout(id);
  }, [firstVisit, opened]));
  const [picked, setPicked] = useState<number | null>(null);
  const dayIdx = picked ?? Math.max(0, days.findIndex((d) => d.isToday));
  const day = days[dayIdx];
  const detail = useMemo(() => (day ? dayDetail(all, learning, day.start) : null), [all, learning, day]);
  const maxWords = Math.max(1, ...days.map((d) => d.words));
  const why = b.next ? whyNext(b.next, now) : null;
  const score = useMemo(() => scoreOf(learning, statusOf, target), [learning, target]);
  const firstName = (profile?.name || '').trim().split(/\s+/)[0] || t('there');
  const open = (id: string) => router.push({ pathname: '/skill', params: { id } });

  const latest = sessions[0];
  const latestFix = latest ? latest.analysis.grammar.find((g) => g.quote && g.fix) : undefined;
  const yourWeek = <WeekRings rings={card.rings} days={card.days} started={card.started} hasBefore={card.hasBefore} onOpen={() => router.push('/weekly')} />;

  // The top of Home: who is here, one line to get going, the guide and the notifications.
  const header = (
    <FadeIn>
      <LinearGradient colors={['#F4477A', colors.brand, '#C71F55']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        {/* The Lango mark, large and faint, so the top of Home is unmistakably Lango. */}
        <View style={styles.heroMark} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Logo size={150} />
        </View>
        {/* The brand first: the mark, the name and the slogan. Then who is here. */}
        <View style={styles.heroTop}>
          <Logo size={44} />
          <View style={[{ flex: 1, minWidth: 0 }, startSpace(6)]}>
            <T w="extrabold" size={21} color={colors.white} numberOfLines={1} style={{ lineHeight: 26 }}>Lango AI</T>
            {narrow ? null : <T w="semibold" size={11} color="rgba(255,255,255,0.88)" numberOfLines={2}>{t('Speak smarter. Learn faster.')}</T>}
          </View>
          <View ref={guideTarget('guide')} collapsable={false}>
            <Pressable onPress={guide} style={({ pressed }) => [styles.heroIcon, { opacity: pressed || guideState === 'loading' ? 0.6 : 1 }]} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('Guide')}>
              <Ionicons name="compass-outline" size={20} color={colors.white} />
            </Pressable>
          </View>
          <Pressable onPress={() => { tap(); router.push('/notifications'); }} style={({ pressed }) => [styles.heroIcon, { opacity: pressed ? 0.8 : 1 }]} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('Notifications')}>
            <Ionicons name="notifications-outline" size={19} color={colors.white} />
          </Pressable>
        </View>
        {/* On a narrow phone the slogan gets a line of its own, so it is never cut. */}
        {narrow ? <T w="semibold" size={12} color="rgba(255,255,255,0.9)" style={{ marginTop: 8 }}>{t('Speak smarter. Learn faster.')}</T> : null}
        <Pressable onPress={() => { tap(); router.navigate('/profile'); }} accessibilityRole="button" accessibilityLabel={t('Profile')} style={styles.hello}>
          <View style={styles.avatarRing}><Avatar name={profile?.name} photo={profile?.photo} size={30} /></View>
          <T w="medium" size={13} color="rgba(255,255,255,0.85)" numberOfLines={1}>{t(greeting())}</T>
          {/* Aligned with the page, not with the name's own script: an Arabic name stays in line on an English page. */}
          <T w="bold" size={14} color={colors.white} numberOfLines={1} style={{ flexShrink: 1, textAlign: isRTL() ? 'right' : 'left' }}>{firstName}</T>
        </Pressable>
        <MethodSlides mastered={score.mastered} right={score.right} />
        {/* The main idea, inside the top of Home: the Live Coach. */}
        <View ref={guideTarget('live')} collapsable={false} style={{ marginTop: 14 }}><LiveCoachCard /></View>
      </LinearGradient>
    </FadeIn>
  );
  // Offered once, to someone who has used the app before and has not taken or skipped it. Part of the page, so
  // it covers nothing. Someone new does not see it unless the tour could not be loaded.
  const guideOffer = profile && !profile.guideSeen && (!newcomer || loadFailed) ? (
    <FadeIn delay={40}>
      <View style={styles.offer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[styles.roundIcon, { width: 38, height: 38, backgroundColor: colors.brandSoft }]}><Ionicons name="compass" size={20} color={colors.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={15}>{t(sessions.length ? 'Take a quick tour of Lango' : 'New here? Take the guide')}</T>
          </View>
        </View>
        <View style={styles.offerActions}>
          <Pressable onPress={skipGuide} accessibilityRole="button" style={({ pressed }) => [styles.offerSkip, { opacity: pressed ? 0.8 : 1 }]}>
            <T w="semibold" size={14} color={colors.inkSoft}>{t('Skip')}</T>
          </Pressable>
          <Pressable onPress={guide} accessibilityRole="button" style={({ pressed }) => [styles.offerGo, { opacity: pressed ? 0.9 : 1 }]}>
            <T w="semibold" size={14} color={colors.white}>{t('Show me around')}</T>
          </Pressable>
        </View>
      </View>
    </FadeIn>
  ) : null;
  const guideFailed = guideState === 'failed' ? <T size={13} color={colors.brandDark} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{t('The guide could not be loaded. Check your connection and try again.')}</T> : null;
  const weekCardView = <View ref={guideTarget('week')} collapsable={false}>{yourWeek}</View>;
  const todayCard = (
    <View ref={guideTarget('today')} collapsable={false}>
      <TodayCard n={today} onOpen={() => router.navigate('/performance')} />
    </View>
  );

  // First visit: one message, one action. Everything else appears once there is something to show.
  if (sessions.length === 0) {
    return (
      <Screen>
        <ScrollView ref={list} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
          {header}
          {guideFailed}
          {guideOffer}
          {/* The Live Coach is in the top of Home. Recording one conversation yourself is the second way. */}
          <FadeIn delay={120}>
            <RecordCta second title={t('Or record yourself')} sub={t('30 seconds is enough.')} onPress={() => router.push('/practice')} />
          </FadeIn>
          {/* The week, empty for now: it says so and promises nothing. */}
          <FadeIn delay={150}>{weekCardView}</FadeIn>
          <FadeIn delay={180}>{todayCard}</FadeIn>
          {/* The explanation comes last: what to do is above it. */}
          <FadeIn delay={210}>
            <SectionTitle right={<Pressable onPress={() => { tap(); router.push('/intro'); }} hitSlop={8} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{t('See how it works')}</T></Pressable>}>{t('How Lango works')}</SectionTitle>
            {/* Two by two on a narrow phone: four across cuts the longer words. */}
            <View style={[styles.steps, narrow && { flexWrap: 'wrap' }]}>
              <StepTile wide={narrow} n={1} icon="radio" label={t('Turn on Live Coach')} />
              <StepTile wide={narrow} n={2} icon="stats-chart" label={t('See your mistakes')} />
              <StepTile wide={narrow} n={3} icon="barbell" label={t('Practice them')} />
              <StepTile wide={narrow} n={4} icon="trending-up" label={t('Level up')} />
            </View>
            <Pressable onPress={() => { tap(); router.push('/demo'); }} style={({ pressed }) => [styles.textLink, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button" accessibilityLabel={t('See a sample analysis')}>
              <Ionicons name="play-circle-outline" size={18} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>{t('Not ready to talk? See a sample analysis')}</T>
            </Pressable>
          </FadeIn>
        </ScrollView>
        <HomeWelcome />
        <VoicePrompt />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView ref={list} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        {header}
        {guideFailed}
        {guideOffer}

        {/* 1. The Live Coach is in the top of Home. Recording one conversation yourself is the second way. */}
        <FadeIn delay={30}>
          <RecordCta second title={t('Or record yourself')} sub={t('30 seconds is enough.')} onPress={() => router.push('/practice')} />
          {/* Car mode, one tap from Home so it can be opened before driving. Nothing starts here. */}
          <Pressable onPress={() => { tap(); router.push('/car'); }} style={({ pressed }) => [styles.rowCard, { marginTop: space.md, opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={`${t('Car mode')}. ${t('Practise by voice while you drive')}`}>
            <View style={styles.carIcon}><Ionicons name="car-sport" size={20} color={colors.white} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semibold" size={15}>{t('Car mode')}</T>
              <T size={13} color={colors.inkSoft}>{t('Practise by voice while you drive')}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
          </Pressable>
        </FadeIn>

        {/* Your week, then today in three numbers */}
        <FadeIn delay={40}>{weekCardView}</FadeIn>
        <FadeIn delay={50}>{todayCard}</FadeIn>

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
          <View style={[styles.win, { backgroundColor: colors.brandSoft }]}>
            <View style={styles.winTop}>
              <View style={styles.winIcon}><Ionicons name={win.icon} size={18} color={colors.white} /></View>
              <T w="semibold" size={15} style={[{ flex: 1 }, startSpace(10)]}>{t(win.text, win.vars)}</T>
            </View>
          </View>
        </Pressable>
        <Card style={{ marginTop: space.md }}>
          <View style={styles.bars}>
            {days.map((d, i) => {
              const sel = i === dayIdx;
              return (
                <Pressable key={d.start} onPress={() => { tap(); setPicked(i); }} style={styles.barCol} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={`${dayLetter(d.day)}: ${t('{n} words', { n: d.words })}`}>
                  <View style={[styles.barTrack, sel && { backgroundColor: colors.brandSoft }]}>
                    {d.words > 0 ? (
                      <View style={{ width: '100%', height: `${Math.max(8, (d.words / maxWords) * 100)}%`, borderRadius: 10, backgroundColor: sel ? colors.brand : '#F6A5BB' }} />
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
      </ScrollView>
      <HomeWelcome />
      <VoicePrompt />
    </Screen>
  );
}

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

/**
 * Today in three numbers, under the week. With nothing recorded today it says so: a "0 mistakes" there
 * would read like praise for a day without a single word.
 */
function TodayCard({ n, onOpen }: { n: TodayNumbers; onOpen: () => void }) {
  const { t } = useT();
  const none = n.sessions === 0;
  // No number for mistakes when the coach analysed none of today's sessions.
  const mistakes = n.mistakes == null ? '-' : String(n.mistakes);
  const said = none ? t('Nothing recorded today yet.') : `${t('{n} words', { n: n.words })}${n.mistakes == null ? '' : `, ${t('{n} mistakes', { n: n.mistakes })}`}, ${t('{n} filler words', { n: n.fillers })}`;
  return (
    <Pressable onPress={() => { tap(); onOpen(); }} accessibilityRole="button" accessibilityLabel={`${t('Today')}. ${said}`} style={({ pressed }) => [styles.today, { opacity: pressed ? 0.94 : 1 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T w="bold" size={17}>{t('Today')}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <T w="semibold" size={13} color={colors.brand}>{t('My performance')}</T>
          <Ionicons name={dirIcon('chevron-forward')} size={15} color={colors.brand} />
        </View>
      </View>
      <View style={styles.todayRow}>
        <TodayStat value={none ? '0' : String(n.words)} label={t('words')} color={colors.ink} soft={colors.cardMuted} icon="chatbubble-ellipses" />
        <TodayStat value={none ? '-' : mistakes} label={t('mistakes')} color={colors.grammar} soft={colors.grammarSoft} icon="alert-circle" />
        <TodayStat value={none ? '-' : String(n.fillers)} label={t('filler words')} color={colors.filler} soft={colors.fillerSoft} icon="ellipsis-horizontal-circle" />
      </View>
      {none ? <T size={12} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: space.sm }}>{t('Nothing recorded today yet. Turn on Lango in your next conversation.')}</T> : null}
    </Pressable>
  );
}

function TodayStat({ value, label, color, soft, icon }: { value: string; label: string; color: string; soft: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={[styles.todayStat, { backgroundColor: soft }]}>
      <Ionicons name={icon} size={16} color={color} />
      <T w="extrabold" size={22} color={color === colors.filler ? colors.ink : color} numberOfLines={1} style={{ lineHeight: 28, marginTop: 2 }}>{value}</T>
      <T w="medium" size={11} color={colors.inkSoft} numberOfLines={2} style={{ maxWidth: '100%', textAlign: 'center', lineHeight: 14 }}>{label}</T>
    </View>
  );
}

function StepTile({ n, icon, label, wide }: { n: number; icon: keyof typeof Ionicons.glyphMap; label: string; wide?: boolean }) {
  return (
    <View style={[styles.step, wide && { flexBasis: '46%' }]}>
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
  hero: { borderRadius: radius.xl, padding: space.lg, overflow: 'hidden' },
  // The mark again, large and faint, beside the sliding line: clear of the buttons above it.
  heroMark: { position: 'absolute', top: 78, end: -36, opacity: 0.11 },
  heroTop: { flexDirection: 'row', alignItems: 'center' },
  hello: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingVertical: 4, paddingStart: 4, paddingEnd: 14 },
  heroIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', marginStart: 6 },
  avatarRing: { padding: 2, borderRadius: 30, borderWidth: 2, borderColor: 'rgba(255,255,255,0.55)' },
  offer: { marginTop: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 1.5, borderColor: colors.brandSoft, ...shadow },
  offerActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 10 },
  offerSkip: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  offerGo: { minHeight: 44, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: colors.brand, justifyContent: 'center' },
  today: { marginTop: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, ...shadow },
  todayRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  todayStat: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 4 },
  win: { borderRadius: radius.xl, padding: space.lg },
  winTop: { flexDirection: 'row', alignItems: 'center' },
  winIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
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
  carIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#12493F', alignItems: 'center', justifyContent: 'center' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  best: { marginTop: space.lg, borderWidth: 1.5, borderColor: colors.goodSoft },
  roundIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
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
