// Home: the learner's own communication dashboard. Who they are, today's win, the week from Monday to
// Sunday, the weekly report, the areas that matter most, the biggest improvement and one next step.
// Everything is read from saved data (sessions and the learning profile) and memoised; nothing here
// calls the network or opens a recording.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Card, Screen, SectionTitle, T, fmtDate, fmtDay, fmtTime, tap } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { FadeIn } from '@/components/FadeIn';
import { SkillCard } from '@/components/SkillCard';
import { CoachPlan } from '@/components/CoachPlan';
import { NextPractice } from '@/components/NextPractice';
import { ownSessions, useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { board, whyNext } from '@/lib/skills';
import { weekly } from '@/lib/insights';
import { biggestImprovement, dayDetail, dayStart, todaysWin, topAreas, weekDays, type Trend } from '@/lib/home';
import { skillTitle } from '@/lib/skillText';
import { targetName } from '@/lib/target';
import { colors, radius, shadow, space } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { dayLetter, dirIcon, startSpace } from '@/lib/i18n';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const TREND: Record<Trend, { text: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = {
  better: { text: 'Improving', icon: 'trending-up', color: colors.good, bg: colors.goodSoft },
  worse: { text: 'Needs attention', icon: 'trending-down', color: colors.grammar, bg: colors.grammarSoft },
  steady: { text: 'Steady', icon: 'remove', color: colors.inkSoft, bg: colors.cardMuted },
  new: { text: 'New', icon: 'sparkles', color: colors.violet1, bg: colors.vocabSoft },
};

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
  const b = useMemo(() => board(learning, target, now), [learning, target, now]);
  const win = useMemo(() => todaysWin(all, learning, week.fillersPer100, now), [all, learning, week, now]);
  const areas = useMemo(() => topAreas(b.top.length ? b.top : b.today, now), [b, now]);
  const best = useMemo(() => biggestImprovement(learning, target, week, now), [learning, target, week, now]);
  const [picked, setPicked] = useState<number | null>(null);
  const dayIdx = picked ?? Math.max(0, days.findIndex((d) => d.isToday));
  const day = days[dayIdx];
  const detail = useMemo(() => (day ? dayDetail(all, learning, day.start) : null), [all, learning, day]);
  const maxWords = Math.max(1, ...days.map((d) => d.words));
  const weekWords = days.reduce((a, d) => a + d.words, 0);
  const weekSecs = days.reduce((a, d) => a + d.seconds, 0);
  const weekSessions = days.reduce((a, d) => a + d.sessions, 0);
  const why = b.next ? whyNext(b.next, now) : null;
  const firstName = (profile?.name || '').trim().split(/\s+/)[0] || t('there');
  const open = (id: string) => router.push({ pathname: '/skill', params: { id } });

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        {/* 1. Who they are */}
        <FadeIn style={styles.header}>
          <Pressable onPress={() => { tap(); router.push('/profile'); }} accessibilityRole="button" accessibilityLabel={t('Profile')} hitSlop={6}>
            <Avatar name={profile?.name} photo={profile?.photo} size={52} />
          </Pressable>
          <View style={[{ flex: 1, minWidth: 0 }, startSpace(12)]}>
            <T size={13} color={colors.inkSoft}>{t(greeting())}</T>
            <T w="bold" size={22} numberOfLines={1} style={{ lineHeight: 30 }}>{firstName}</T>
          </View>
          <Pressable onPress={() => { tap(); router.push('/notifications'); }} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('Notifications')}>
            <Ionicons name="notifications-outline" size={21} color={colors.ink} />
          </Pressable>
          <Pressable onPress={() => { tap(); router.push('/profile'); }} style={[styles.iconBtn, startSpace(8)]} accessibilityRole="button" accessibilityLabel={t('Settings')}>
            <Ionicons name="settings-outline" size={20} color={colors.ink} />
          </Pressable>
        </FadeIn>
        <T size={14} color={colors.inkSoft} style={{ marginTop: 6 }}>
          {t(sessions.length ? "Welcome back. Let's see how you've improved." : 'Your speaking journey starts here.')}
        </T>

        {/* 2. Today's win */}
        <FadeIn delay={60}>
          <Pressable onPress={() => { tap(); router.push(win.welcome ? '/practice' : '/weekly'); }} accessibilityRole="button" accessibilityLabel={t(win.text, win.vars)}>
            <LinearGradient colors={[colors.violet1, colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.win}>
              <View style={styles.winTop}>
                <View style={styles.winIcon}><Ionicons name={win.icon} size={20} color={colors.white} /></View>
                <T w="semibold" size={12} color="rgba(255,255,255,0.85)" style={startSpace(10)}>{t("TODAY'S WIN")}</T>
              </View>
              <T w="bold" size={20} color={colors.white} style={{ marginTop: 10, lineHeight: 28 }}>{t(win.text, win.vars)}</T>
              {win.welcome ? (
                <View style={styles.winBtn}>
                  <Ionicons name="mic" size={16} color={colors.violet2} />
                  <T w="semibold" size={14} color={colors.violet2}>{t('Start recording')}</T>
                </View>
              ) : (
                <View style={styles.winStats}>
                  <WinStat value={String(weekWords)} label={t('words this week')} />
                  <WinStat value={weekSecs >= 60 ? t('{n} min', { n: Math.round(weekSecs / 60) }) : `${weekSecs}s`} label={t('speaking time')} />
                  <WinStat value={String(weekSessions)} label={t(weekSessions === 1 ? 'session' : 'sessions')} />
                </View>
              )}
            </LinearGradient>
          </Pressable>
        </FadeIn>

        {sessions.length === 0 ? (
          <Pressable onPress={() => { tap(); router.push('/demo'); }} style={({ pressed }) => [styles.rowCard, { marginTop: space.md, opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('See a sample analysis')}>
            <View style={[styles.roundIcon, { backgroundColor: colors.brand }]}><Ionicons name="play" size={20} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={15}>{t('New here? See a sample analysis')}</T>
              <T size={13} color={colors.inkSoft}>{t('A real job interview answer, coached in seconds.')}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
          </Pressable>
        ) : null}

        {/* 3. The week, Monday to Sunday */}
        <SectionTitle>{t('This week')}</SectionTitle>
        <Card>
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

        {/* 4. Weekly report preview */}
        {sessions.length > 0 ? (
          <FadeIn delay={120}>
            <Pressable onPress={() => { tap(); router.push('/weekly'); }} style={({ pressed }) => [styles.report, { opacity: pressed ? 0.92 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Your weekly report')}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={[styles.roundIcon, { backgroundColor: colors.vocabSoft }]}><Ionicons name="stats-chart" size={18} color={colors.violet1} /></View>
                <View style={[{ flex: 1 }, startSpace(12)]}>
                  <T w="bold" size={16}>{t('Your weekly report')}</T>
                  <T size={12} color={colors.inkFaint}>{t('Last 7 days next to the week before')}</T>
                </View>
                <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
              </View>
              <View style={styles.reportGrid}>
                <ReportLine icon="calendar-outline" text={t('{n} sessions on {d} days', { n: week.sessions, d: week.days })} />
                {week.fillersPer100.now != null ? (
                  <ReportLine
                    icon={week.fillersPer100.before != null && week.fillersPer100.now < week.fillersPer100.before ? 'trending-down' : 'pulse-outline'}
                    text={week.fillersPer100.before != null ? t('Filler words: {now} per 100 words (was {before})', { now: week.fillersPer100.now, before: week.fillersPer100.before }) : t('Filler words: {now} per 100 words', { now: week.fillersPer100.now })}
                  />
                ) : null}
                {areas[0] ? <ReportLine icon="alert-circle-outline" text={t('Main habit: {x}', { x: skillTitle(areas[0].skill) })} /> : null}
                {week.vocabTips ? <ReportLine icon="sparkles-outline" text={t('{n} better word choices suggested', { n: week.vocabTips })} /> : null}
                {best ? <ReportLine icon="trophy-outline" text={t(best.text, best.vars)} /> : null}
              </View>
            </Pressable>
          </FadeIn>
        ) : null}

        {/* 5. Top areas to improve */}
        {areas.length ? (
          <>
            <SectionTitle right={<Pressable onPress={() => router.push('/learn')} hitSlop={8}><T w="semibold" size={14} color={colors.brand}>{t('See all')}</T></Pressable>}>{t('Your top areas to improve')}</SectionTitle>
            {areas.map(({ skill, trend }) => (
              <SkillCard
                key={skill.id}
                skill={skill}
                now={now}
                onPress={() => open(skill.id)}
                badge={(
                  <View style={[styles.trend, { backgroundColor: TREND[trend].bg }]}>
                    <Ionicons name={TREND[trend].icon} size={12} color={TREND[trend].color} />
                    <T w="semibold" size={11} color={TREND[trend].color}>{t(TREND[trend].text)}</T>
                  </View>
                )}
              />
            ))}
          </>
        ) : null}

        {/* 6. Biggest positive improvement */}
        {best ? (
          <Pressable onPress={() => { tap(); if (best.skillId) open(best.skillId); else router.push('/weekly'); }} style={({ pressed }) => [styles.rowCard, styles.best, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
            <View style={[styles.roundIcon, { backgroundColor: colors.good }]}><Ionicons name={best.icon} size={20} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={12} color={colors.good}>{t('YOUR BIGGEST IMPROVEMENT')}</T>
              <T w="medium" size={14}>{t(best.text, best.vars)}</T>
              {best.skillId ? <T size={12} color={colors.inkSoft} numberOfLines={1} content>{skillTitle(learning.skills.find((s) => s.id === best.skillId)!)}</T> : null}
            </View>
          </Pressable>
        ) : null}

        {/* 7. One recommended next step */}
        {b.next && why ? (
          <>
            <SectionTitle>{t('Recommended for you')}</SectionTitle>
            <Pressable onPress={() => { tap(); open(b.next!.id); }} style={({ pressed }) => [styles.rowCard, { borderWidth: 1.5, borderColor: colors.brandSoft, opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
              <View style={[styles.roundIcon, { backgroundColor: colors.brandSoft }]}><Ionicons name="compass" size={20} color={colors.brand} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={15} numberOfLines={1} content>{t('Practice: {x}', { x: skillTitle(b.next) })}</T>
                <T size={13} color={colors.inkSoft}>{t(why.text, why.vars)}</T>
              </View>
              <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
            </Pressable>
          </>
        ) : sessions.length > 0 ? <NextPractice /> : null}

        {/* 8. Secondary: the plan, links and recent sessions */}
        {sessions.length > 0 ? <CoachPlan /> : null}
        {sessions.length > 0 ? (
          <View style={styles.links}>
            <LinkTile icon="ribbon" color={colors.gold} label={t('Learning records')} onPress={() => router.push('/records')} />
            <LinkTile icon="trophy" color={colors.violet1} label={t('Practice library')} onPress={() => router.push('/library')} />
          </View>
        ) : null}

        {sessions.length > 0 ? (
          <>
            <SectionTitle right={<Pressable onPress={() => router.push('/sessions')} hitSlop={8}><T w="semibold" size={14} color={colors.brand}>{t('See all')}</T></Pressable>}>{t('Recent')}</SectionTitle>
            {sessions.slice(0, 3).map((s) => (
              <Pressable key={s.id} onPress={() => router.push(`/session/${s.id}`)} style={({ pressed }) => [styles.rowCard, { marginBottom: space.sm, opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
                <View style={[styles.roundIcon, { backgroundColor: colors.brandSoft }]}><T w="bold" size={14} color={colors.brand}>{s.analysis.overall.toFixed(1)}</T></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="medium" size={14} numberOfLines={1} content>{s.transcript}</T>
                  <T size={12} color={colors.inkFaint}>{fmtDate(s.createdAt)}{s.target && s.target !== 'en' ? ` · ${t(targetName(s.target))}` : ''}</T>
                </View>
                <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
              </Pressable>
            ))}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function WinStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T w="bold" size={18} color={colors.white} numberOfLines={1}>{value}</T>
      <T size={11} color="rgba(255,255,255,0.8)" numberOfLines={1}>{label}</T>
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

function ReportLine({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.reportLine}>
      <Ionicons name={icon} size={15} color={colors.violet1} style={{ marginTop: 2 }} />
      <T size={13} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

function LinkTile({ icon, color, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.link, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={18} color={color} />
      <T w="semibold" size={13} style={{ flexShrink: 1 }} numberOfLines={2}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.xl, paddingBottom: space.xxxl, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
  win: { marginTop: space.lg, borderRadius: radius.xl, padding: space.xl },
  winTop: { flexDirection: 'row', alignItems: 'center' },
  winIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  winBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: space.lg, paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.white },
  winStats: { flexDirection: 'row', gap: space.md, marginTop: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.35)' },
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
  links: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  link: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 10, ...shadow },
});
