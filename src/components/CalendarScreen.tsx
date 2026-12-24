// The calendar screen. Not connected: what Lango reads, where it is kept, and one button to Google.
// Connected: the meetings it knows about, when they were read, Update, the reminder switch and Disconnect.
// Nothing is read from the calendar when this screen opens: only Connect and Update do that, on a tap.
// (Coming back from Google after the Connect tap finishes that same tap's work.)
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtClock, fmtDay } from './ui';
import { Loading } from './Loading';
import { useStore } from '@/lib/store';
import { getLive } from '@/lib/liveCoach';
import { ageOf, isStale, type CalEvent } from '@/lib/calendar';
import { clearCalendar, saveMeetings, setCalendarNotify, useCalendar } from '@/lib/calendarStore';
import { CalendarError, DAYS_AHEAD, calendarAvailable, fetchMeetings, forgetKey, goToGoogle, hasKey, readReturn, returnHandled } from '@/lib/googleCalendar';
import { askWebNotify, showWebNotify, webNotify } from '@/lib/webNotify';
import { dayStart } from '@/lib/home';
import { colors, radius, space } from '@/lib/theme';
import { useT } from '@/lib/useT';

type Busy = '' | 'reading' | 'leaving';
const PROBLEMS = {
  denied: 'Lango was not given access to your calendar, so nothing was connected.',
  again: 'Google needs you to sign in again. Tap Connect Google Calendar.',
  failed: 'The answer from Google could not be checked. Please try again.',
  off: 'Google refused the request. The calendar connection is not fully set up yet.',
  network: 'Your calendar could not be read. Check your connection and try again.',
} as const;

export default function CalendarScreen() {
  const { ready } = useStore();
  const { t } = useT();
  const router = useRouter();
  const cal = useCalendar();
  // Back from Google after the Connect or Update tap: finish what that tap started.
  const [back0] = useState(readReturn);
  const [busy, setBusy] = useState<Busy>(back0?.ok ? 'reading' : '');
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | ''>(back0 && !back0.ok ? back0.reason : '');
  const [note, setNote] = useState('');
  const [perm, setPerm] = useState(() => webNotify());
  const [now, setNow] = useState(() => Date.now());

  const load = () => fetchMeetings().then(
    (events) => { saveMeetings(events); setNow(Date.now()); },
    (e) => { const kind = e instanceof CalendarError ? e.kind : 'network'; setProblem(kind === 'key' ? 'again' : kind); },
  ).finally(() => setBusy(''));
  const read = () => { setBusy('reading'); setProblem(''); load(); };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    returnHandled();
    if (back0?.ok) load();
    // Runs once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ready || !cal.loaded) return <Loading />;
  const data = cal.data;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/home'));
  // Going to Google leaves this page, which would end the Live Coach without a word. Say so instead.
  const leave = (quiet: boolean) => {
    if (getLive().on) { setNote(t('Turn off the Live Coach first. Reading your calendar leaves this page for a moment.')); return; }
    setNote('');
    setBusy('leaving');
    goToGoogle(quiet);
  };
  const connect = () => leave(false);
  // Update: with the key still in memory it is one request. Otherwise through Google and straight back.
  const update = () => { if (hasKey()) read(); else leave(true); };
  const disconnect = () => { forgetKey(); clearCalendar(); setProblem(''); setNote(t('Disconnected. The saved meetings were removed from this device.')); };
  const remind = async (on: boolean) => {
    setNote('');
    if (!on) { setCalendarNotify(false); return; }
    const p = await askWebNotify();
    setPerm(p);
    // Shown at once, so the learner sees what a reminder looks like, and Lango knows this browser can show one
    // (some phone browsers allow the permission and still refuse the notification).
    if (p === 'granted' && showWebNotify(t('Meeting reminders are on'), t('Lango will remind you 10 minutes before a meeting, while it is open.'), 'lango-reminders', () => {})) setCalendarNotify(true);
    else setNote(t(p === 'denied' ? 'Notifications are blocked for this site in your browser. Allow them in the browser settings, then turn this on again.' : 'This browser cannot show notifications. The reminder still appears on Home.'));
  };
  const problemLine = problem ? <T size={14} color={colors.brandDark} style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{t(PROBLEMS[problem])}</T> : null;
  const noteLine = note ? <T size={14} color={colors.inkSoft} style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{note}</T> : null;

  if (!data) {
    return (
      <Screen>
        <Header title={t('Calendar')} onBack={back} />
        <ScrollView contentContainerStyle={styles.page}>
          <View style={styles.big}><Ionicons name="calendar" size={30} color={colors.brand} /></View>
          <T w="extrabold" size={24} style={{ marginTop: 14, lineHeight: 31 }} accessibilityRole="header">{t('Let Lango know your meetings')}</T>
          <T size={15} color={colors.inkSoft} style={{ marginTop: 6, lineHeight: 22 }}>{t('Lango reminds you before a meeting, and afterwards tells you one thing you said well and one thing to fix.')}</T>
          <Card style={{ marginTop: 18, gap: 14 }}>
            <Point icon="eye-outline" title={t('What Lango reads')} body={t('The title and the time of your meetings for the next two weeks. Nothing else, and it cannot change your calendar.')} />
            <Point icon="phone-portrait-outline" title={t('Where it is kept')} body={t('On this device only. Your meetings are not sent to the Lango server or to the AI.')} />
            <Point icon="hand-left-outline" title={t('You stay in control')} body={t('Lango reads your calendar only when you tap Connect or Update. Disconnect removes the saved meetings.')} />
          </Card>
          {calendarAvailable ? (
            <Button label={t('Connect Google Calendar')} icon="logo-google" loading={busy !== ''} onPress={connect} style={{ marginTop: 20 }} />
          ) : (
            <Card muted style={{ marginTop: 20 }}>
              <T size={14} color={colors.inkSoft}>{t(Platform.OS === 'web' ? 'The calendar connection is not set up on this copy of Lango yet.' : 'The calendar connection works in the web version of Lango for now.')}</T>
            </Card>
          )}
          {calendarAvailable ? <T size={12} color={colors.inkFaint} style={{ marginTop: 10, textAlign: 'center' }}>{t('You will choose your account on Google and come back here.')}</T> : null}
          {problemLine}
          {noteLine}
        </ScrollView>
      </Screen>
    );
  }

  const today = dayStart(now);
  const ahead = data.events.filter((e) => e.end > now).slice(0, 12);
  const age = ageOf(data.fetchedAt, now);
  let lastDay = -1;
  return (
    <Screen>
      <Header title={t('Calendar')} onBack={back} />
      <ScrollView contentContainerStyle={styles.page}>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={styles.badge}><Ionicons name="checkmark" size={20} color={colors.good} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={16}>{t('Google Calendar is connected')}</T>
              <T size={13} color={isStale(data.fetchedAt, now) ? colors.brandDark : colors.inkSoft} style={{ marginTop: 2 }}>{t(age.text, age.vars)}</T>
            </View>
          </View>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 19 }}>{t('Meetings you add or move later appear after you tap Update.')}</T>
          <Button label={t('Update')} icon="refresh" variant="secondary" loading={busy !== ''} onPress={update} style={{ marginTop: 12 }} />
          {problemLine}
          {noteLine}
        </Card>

        <SectionTitle>{t('Coming up')}</SectionTitle>
        {ahead.length ? ahead.map((e) => {
          const day = dayStart(e.start);
          const head = day !== lastDay;
          lastDay = day;
          return (
            <View key={e.id}>
              {head ? <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 6, marginBottom: 6 }}>{day === today ? t('Today') : fmtDay(e.start)}</T> : null}
              <Meeting e={e} untitled={t('Meeting')} />
            </View>
          );
        }) : (
          <Card muted><T size={14} color={colors.inkSoft}>{t('No meetings with other people in the next {n} days.', { n: DAYS_AHEAD })}</T></Card>
        )}

        <SectionTitle>{t('Reminders')}</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semibold" size={15}>{t('Remind me 10 minutes before')}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 19 }}>{t('A notification from your browser, while Lango is open in a tab. A web page cannot remind you after it is closed.')}</T>
            </View>
            <Switch value={data.notify === true && perm === 'granted'} onValueChange={remind} trackColor={{ true: colors.brand, false: colors.line }} accessibilityLabel={t('Remind me 10 minutes before')} />
          </View>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 19 }}>{t('The reminder also shows on Home, with one tap to turn on the Live Coach or to rehearse.')}</T>
        </Card>

        <Button label={t('Disconnect calendar')} variant="ghost" onPress={disconnect} style={{ marginTop: 22 }} />
        <T size={12} color={colors.inkFaint} style={{ textAlign: 'center', lineHeight: 18 }}>{t('This removes the saved meetings from this device. You can also remove Lango in your Google account, under Security.')}</T>
      </ScrollView>
    </Screen>
  );
}

function Point({ icon, title, body }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Ionicons name={icon} size={20} color={colors.brand} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={15}>{title}</T>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 19 }}>{body}</T>
      </View>
    </View>
  );
}

function Meeting({ e, untitled }: { e: CalEvent; untitled: string }) {
  return (
    <View style={styles.meeting}>
      <T w="semibold" size={13} color={colors.brand} style={{ width: 76 }} numberOfLines={1}>{fmtClock(e.start)}</T>
      <T size={14} style={{ flex: 1, minWidth: 0 }} numberOfLines={2} content>{e.title || untitled}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.xl, paddingBottom: space.xxxl, width: '100%', maxWidth: 640, alignSelf: 'center' },
  big: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  badge: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.goodSoft, alignItems: 'center', justifyContent: 'center' },
  meeting: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, marginBottom: 8 },
});
