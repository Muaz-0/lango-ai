// Daily report: one day of speaking and practice, from saved data only. Opened from Home's week and
// from the daily report notification (/daily?day=<time>). A day with nothing saved says so.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtClock, fmtDay, fmtTime, tap } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { useStore } from '@/lib/store';
import { dayDetail, dayStart } from '@/lib/home';
import { useCalendar } from '@/lib/calendarStore';
import { dayMeetings } from '@/lib/calendar';
import { skillTitle } from '@/lib/skillText';
import { colors, radius, space } from '@/lib/theme';
import { dirIcon, tr } from '@/lib/i18n';

export default function Daily() {
  const { ready, sessions, learning } = useStore();
  const router = useRouter();
  const { day } = useLocalSearchParams<{ day?: string }>();
  const [openedAt] = useState(() => Date.now());
  const today = dayStart(openedAt);
  const start = Number.isFinite(Number(day)) && Number(day) > 0 ? dayStart(Number(day)) : today;
  const d = useMemo(() => dayDetail(sessions, learning, start), [sessions, learning, start]);
  // The day's meetings, for someone who connected a calendar: which ones Lango listened in.
  const events = useCalendar().data?.events;
  const meetings = useMemo(() => (events ? dayMeetings(events, sessions, start) : []), [events, sessions, start]);
  if (!ready) return <Loading />;
  const words = d.sessions.reduce((a, s) => a + s.wordCount, 0);
  const secs = Math.round(d.sessions.reduce((a, s) => a + (s.durationSec || 0), 0));
  const fillers = d.sessions.reduce((a, s) => a + s.analysis.fillers.reduce((x, f) => x + (f.count || 0), 0), 0);
  const isToday = start === today;

  return (
    <Screen>
      <Header title={tr('Daily report')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <ScrollView contentContainerStyle={styles.page}>
        <T size={13} color={colors.inkSoft}>{isToday ? tr('Today') : fmtDay(start)}</T>
        {meetings.length ? (
          <>
            <SectionTitle>{tr('Your meetings')}</SectionTitle>
            {meetings.map(({ event, recap }) => {
              const to = recap?.fix?.sessionId;
              return (
                <Pressable key={event.id} disabled={!to} onPress={() => { tap(); router.push(`/session/${to}`); }} style={styles.row} accessibilityRole={to ? 'button' : undefined}>
                  <Ionicons name={recap ? 'radio' : 'calendar-outline'} size={18} color={recap ? colors.good : colors.inkFaint} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="semibold" size={14} numberOfLines={2} content>{event.title || tr('Meeting')}</T>
                    <T size={12} color={colors.inkSoft}>{fmtClock(event.start)} · {recap ? (recap.words === 1 ? tr('Lango heard 1 word') : tr('Lango heard {n} words', { n: recap.words })) : event.end > openedAt ? tr('Not started yet') : tr('Lango was not listening')}</T>
                    {recap?.well ? <T size={13} color={colors.good} style={{ marginTop: 4 }} content>{recap.well}</T> : null}
                    {recap?.fix ? <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }} content>{recap.fix.quote} → {recap.fix.better}</T> : null}
                  </View>
                  {to ? <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} /> : null}
                </Pressable>
              );
            })}
          </>
        ) : null}
        {!d.sessions.length && !d.improved.length ? (
          <Card style={{ marginTop: 14, alignItems: 'center', paddingVertical: 26 }}>
            <Ionicons name="calendar-outline" size={32} color={colors.inkFaint} />
            <T w="semibold" size={16} style={{ marginTop: 8, textAlign: 'center' }}>{tr('No speaking on this day.')}</T>
            <Button label={tr('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          </Card>
        ) : (
          <>
            <View style={styles.grid}>
              <Tile icon="chatbubble-outline" value={String(words)} label={tr('Words spoken')} />
              <Tile icon="time-outline" value={secs ? fmtTime(secs) : '-'} label={tr('Speaking time')} />
              <Tile icon="mic-outline" value={String(d.sessions.length)} label={tr('Sessions')} />
              <Tile icon="pulse-outline" value={String(fillers)} label={tr('Filler Words')} />
            </View>
            {d.improved.length ? (
              <>
                <SectionTitle>{tr('Practiced right')}</SectionTitle>
                {d.improved.map((s) => (
                  <Pressable key={s.id} onPress={() => { tap(); router.push({ pathname: '/skill', params: { id: s.id } }); }} style={styles.row} accessibilityRole="button">
                    <Ionicons name="checkmark-circle" size={18} color={colors.good} />
                    <T size={14} style={{ flex: 1 }} numberOfLines={2} content>{skillTitle(s)}</T>
                    <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} />
                  </Pressable>
                ))}
              </>
            ) : null}
            {d.fixes.length ? (
              <>
                <SectionTitle>{tr('Corrections from this day')}</SectionTitle>
                {d.fixes.map((f, i) => (
                  <Pressable key={i} onPress={() => { tap(); router.push(`/session/${f.sessionId}`); }} style={styles.row} accessibilityRole="button">
                    <View style={{ flex: 1 }}>
                      <T size={13} color={colors.grammar} style={{ textDecorationLine: 'line-through' }} content>{f.quote}</T>
                      <T w="semibold" size={14} color={colors.good} content>{f.fix}</T>
                    </View>
                    <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} />
                  </Pressable>
                ))}
              </>
            ) : null}
            <Button label={tr('Practice your mistakes')} icon="barbell" onPress={() => router.push('/learn')} style={{ marginTop: 22 }} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Tile({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <T w="bold" size={22} style={{ marginTop: 6 }} numberOfLines={1}>{value}</T>
      <T size={12} color={colors.inkSoft} numberOfLines={1}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.xl, paddingBottom: space.xxxl, width: '100%', maxWidth: 640, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.md },
  tile: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, marginBottom: 8 },
});
