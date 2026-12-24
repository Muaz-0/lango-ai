// Home, for someone who connected their calendar: the one thing about their meetings that matters right now.
// Before a meeting: it starts soon, with one tap to turn on the Live Coach or to rehearse. After one: a short
// message that starts with something said well, then one correction, from the coaching already saved for what
// Lango heard in it. When Lango was not on, it says so and says nothing else. No network, no AI call.
// Someone who has not connected sees one small offer, which can be closed for good.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { T, fmtClock, tap } from './ui';
import { useStore } from '@/lib/store';
import { useLiveCoach } from '@/lib/liveCoach';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { closeMeeting, closeOffer, useCalendar } from '@/lib/calendarStore';
import { calendarAvailable } from '@/lib/googleCalendar';
import { dayMeetings, isStale, lastEnded, minutesUntil, nextMeeting, phaseOf, recapOf, sceneFor, type CalEvent } from '@/lib/calendar';
import { dayStart } from '@/lib/home';
import { colors, radius, shadow, space } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';

export function MeetingNudge() {
  const { t } = useT();
  const router = useRouter();
  const cal = useCalendar();
  const { sessions } = useStore();
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  const data = cal.data;
  const [now, setNow] = useState(() => Date.now());
  // The minute matters here ("starts in 8 min"), so the time moves on twice a minute, only while Home is on
  // screen and only for someone with a meeting today. Everyone else has no timer.
  const today = dayStart(now);
  const busyDay = !!data && data.events.some((e) => e.end > now && e.start < today + 24 * 60 * 60 * 1000);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    if (!busyDay) return;
    const id = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) setNow(Date.now()); }, 30000);
    return () => clearInterval(id);
  }, [busyDay]));

  const view = useMemo(() => {
    if (!data) return null;
    const next = nextMeeting(data.events, now);
    const phase = next ? phaseOf(next, now) : null;
    const ended = lastEnded(data.events, now);
    const open = ended && !(data.closed || []).includes(ended.id) ? ended : null;
    return { next, phase, ended: open, recap: open ? recapOf(open, sessions) : null };
  }, [data, now, sessions]);
  // The day in one line, in the evening: counted only then.
  const evening = new Date(now).getHours() >= 18;
  const day = useMemo(() => (data && evening ? dayMeetings(data.events, sessions, today) : []), [data, evening, sessions, today]);

  if (!cal.loaded) return null;
  if (!data) {
    if (!calendarAvailable || cal.offerClosed) return null;
    return (
      <View style={[styles.card, styles.row]}>
        <Pressable onPress={() => { tap(); router.push('/calendar'); }} accessibilityRole="button" accessibilityLabel={t('Connect your calendar')} style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.85 : 1 }]}>
          <View style={styles.icon}><Ionicons name="calendar" size={20} color={colors.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={15}>{t('Connect your calendar')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 1 }}>{t('Lango reminds you before your meetings.')}</T>
          </View>
        </Pressable>
        <Close label={t('Not now')} onPress={closeOffer} />
      </View>
    );
  }
  if (!view) return null;
  const name = (e: CalEvent) => e.title || t('Your meeting');
  const rehearse = (e: CalEvent) => {
    tap();
    const scene = sceneFor(e.title);
    if (scene) router.navigate({ pathname: '/talk', params: { scene, pick: String(Date.now()) } });
    else router.push('/meeting');
  };

  const { next, phase, ended, recap } = view;
  // 1. A meeting is about to start, or is on.
  if (next && (phase === 'soon' || phase === 'now')) {
    const mins = minutesUntil(next.start, now);
    return (
      <View style={[styles.card, styles.hot]}>
        <View style={styles.top}>
          <View style={[styles.icon, { backgroundColor: colors.brand }]}><Ionicons name="calendar" size={20} color={colors.white} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semibold" size={12} color={colors.brand}>{phase === 'now' ? t('Happening now') : mins === 1 ? t('Starts in 1 minute') : t('Starts in {n} minutes', { n: mins })}</T>
            <T w="bold" size={16} numberOfLines={2} content>{name(next)}</T>
          </View>
        </View>
        {live.on ? (
          <View style={styles.state}><Ionicons name="radio" size={16} color={colors.good} /><T w="semibold" size={14} color={colors.good}>{t(live.listening ? 'Live Coach is listening' : 'Live Coach is paused')}</T></View>
        ) : (
          <View style={styles.actions}>
            <Pressable onPress={() => { tap('medium'); turn(true); }} accessibilityRole="button" style={({ pressed }) => [styles.go, { opacity: pressed ? 0.9 : 1 }]}>
              <Ionicons name="radio" size={17} color={colors.white} />
              <T w="semibold" size={14} color={colors.white}>{t('Turn on Live Coach')}</T>
            </Pressable>
            {phase === 'soon' ? (
              <Pressable onPress={() => rehearse(next)} accessibilityRole="button" style={({ pressed }) => [styles.alt, { opacity: pressed ? 0.85 : 1 }]}>
                <T w="semibold" size={14} color={colors.brand}>{t('Rehearse first')}</T>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
    );
  }
  // 2. A meeting ended a short while ago: the short message, once.
  if (ended) {
    return (
      <View style={styles.card} accessibilityLiveRegion="polite">
        <View style={styles.top}>
          <View style={[styles.icon, { backgroundColor: recap ? colors.goodSoft : colors.cardMuted }]}><Ionicons name={recap ? 'chatbubble-ellipses' : 'calendar-outline'} size={19} color={recap ? colors.good : colors.inkSoft} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semibold" size={12} color={colors.inkSoft}>{t('After your meeting')}</T>
            <T w="bold" size={16} numberOfLines={2} content>{name(ended)}</T>
          </View>
          <Close label={t('Close')} onPress={() => closeMeeting(ended.id)} />
        </View>
        {recap ? (
          <>
            {recap.well ? (
              <View style={styles.line}>
                <Ionicons name="checkmark-circle" size={17} color={colors.good} style={{ marginTop: 2 }} />
                <T size={14} style={{ flex: 1, lineHeight: 20 }} content>{recap.well}</T>
              </View>
            ) : null}
            {recap.fix ? (
              <Pressable onPress={() => { tap(); router.push(`/session/${recap.fix!.sessionId}`); }} accessibilityRole="button" style={({ pressed }) => [styles.fix, { opacity: pressed ? 0.9 : 1 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="semibold" size={12} color={colors.inkSoft}>{t('One thing to fix')}</T>
                  <T size={13} color={colors.grammar} style={{ textDecorationLine: 'line-through', marginTop: 2 }} content>{recap.fix.quote}</T>
                  <T w="semibold" size={15} color={colors.good} content>{recap.fix.better}</T>
                </View>
                <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
              </Pressable>
            ) : (
              <T size={14} color={colors.inkSoft} style={{ marginTop: 10 }}>{recap.analysed
                ? (recap.words === 1 ? t('Lango heard 1 word and found nothing to correct.') : t('Lango heard {n} words and found nothing to correct.', { n: recap.words }))
                : (recap.words === 1 ? t('Lango heard 1 word') : t('Lango heard {n} words', { n: recap.words }))}</T>
            )}
          </>
        ) : (
          <T size={14} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 20 }}>{t('Lango was not listening in this meeting, so there is nothing to tell you about it.')}</T>
        )}
      </View>
    );
  }
  // 3. The next meeting today.
  if (next && dayStart(next.start) === today) {
    return (
      <View style={[styles.card, styles.row]}>
        <View style={styles.rowMain}>
          <View style={styles.icon}><Ionicons name="calendar" size={20} color={colors.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semibold" size={12} color={colors.inkSoft}>{t('Next meeting at {time}', { time: fmtClock(next.start) })}</T>
            <T w="bold" size={15} numberOfLines={1} content>{name(next)}</T>
          </View>
        </View>
        <Pressable onPress={() => rehearse(next)} accessibilityRole="button" style={({ pressed }) => [styles.alt, { opacity: pressed ? 0.85 : 1 }]}>
          <T w="semibold" size={14} color={colors.brand}>{t('Rehearse')}</T>
        </Pressable>
      </View>
    );
  }
  // 4. The evening: the day's meetings in one line, leading to the daily report.
  if (day.length) {
    const heard = day.filter((m) => m.recap).length;
    return (
      <Pressable onPress={() => { tap(); router.push('/daily'); }} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.row, { opacity: pressed ? 0.9 : 1 }]}>
        <View style={styles.rowMain}>
          <View style={styles.icon}><Ionicons name="moon" size={19} color={colors.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={15}>{t('Your day in meetings')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 1 }}>{t('{n} today. Lango listened in {m}.', { n: day.length, m: heard })}</T>
          </View>
        </View>
        <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
      </Pressable>
    );
  }
  // 5. Nothing known ahead and the saved calendar is old: say so, instead of looking empty.
  if (isStale(data.fetchedAt, now)) {
    return (
      <Pressable onPress={() => { tap(); router.push('/calendar'); }} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.row, { opacity: pressed ? 0.9 : 1 }]}>
        <View style={styles.rowMain}>
          <View style={styles.icon}><Ionicons name="refresh" size={19} color={colors.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={15}>{t('Update your calendar')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 1 }}>{t('Lango has not read it since yesterday or earlier.')}</T>
          </View>
        </View>
        <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
      </Pressable>
    );
  }
  return null;
}

function Close({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name="close" size={18} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  hot: { borderWidth: 1.5, borderColor: colors.brand },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  go: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.brand },
  alt: { minHeight: 44, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  state: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  line: { flexDirection: 'row', gap: 8, marginTop: 12 },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 12 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
