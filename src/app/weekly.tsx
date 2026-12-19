// Weekly report: the last seven days next to the week before, built only from saved practice.
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtDay } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { NextPractice } from '@/components/NextPractice';
import { useStore } from '@/lib/store';
import { weekly } from '@/lib/insights';
import { colors, radius } from '@/lib/theme';
import { ltr, tr } from '@/lib/i18n';

const SKILL_NAMES = { grammar: 'Grammar', vocabulary: 'Vocabulary', fluency: 'Fluency', clarity: 'Clarity' } as const;

export default function Weekly() {
  const { ready, sessions, mastery } = useStore();
  const router = useRouter();
  const w = useMemo(() => weekly(sessions, mastery), [sessions, mastery]);
  if (!ready) return <Loading />;
  const mins = Math.round(w.seconds / 60);

  return (
    <Screen>
      <Header title={tr('Weekly report')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <T size={13} color={colors.inkSoft}>{tr('{from} to {to}', { from: fmtDay(w.from), to: fmtDay(w.to) })}</T>
        {!w.sessions ? (
          <Card style={{ marginTop: 14, alignItems: 'center', paddingVertical: 26 }}>
            <Ionicons name="calendar-outline" size={32} color={colors.inkFaint} />
            <T w="semibold" size={16} style={{ marginTop: 8, textAlign: 'center' }}>{tr('No practice in the last 7 days')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{tr('Your report fills in as you practice. One short session is enough to start.')}</T>
            <Button label={tr('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          </Card>
        ) : (
          <>
            <View style={styles.grid}>
              <Tile icon="mic" color={colors.brand} value={String(w.sessions)} label={tr('Sessions')} sub={w.typedSessions ? tr('{n} typed', { n: w.typedSessions }) : undefined} />
              <Tile icon="time-outline" color={colors.violet1} value={mins ? tr('{n} min', { n: mins }) : ltr(`${w.seconds}s`)} label={tr('Speaking time')} />
              <Tile icon="calendar" color={colors.good} value={`${w.days}/7`} label={tr('Days practiced')} />
              <Tile icon="chatbubble-outline" color={colors.filler} value={String(w.words)} label={tr('Words spoken')} />
            </View>

            <SectionTitle>{tr('Skills this week')}</SectionTitle>
            <Card>
              <Change label={tr('Overall')} now={w.overall.now} before={w.overall.before} />
              {w.scores.map((s) => <Change key={s.skill} label={tr(SKILL_NAMES[s.skill])} now={s.now} before={s.before} />)}
              {!w.hasPrevious ? <T size={12} color={colors.inkFaint} style={{ marginTop: 6 }}>{tr('Practice again next week to see how each skill changes.')}</T> : null}
            </Card>

            <SectionTitle>{tr('Grammar and fluency')}</SectionTitle>
            <Card>
              <Rate label={tr('Grammar fixes per 100 words')} now={w.grammarPer100.now} before={w.grammarPer100.before} />
              <Rate label={tr('Filler words per 100 words')} now={w.fillersPer100.now} before={w.fillersPer100.before} />
              <View style={styles.line}>
                <T size={14} style={{ flex: 1 }}>{tr('Better word choices suggested')}</T>
                <T w="semibold" size={14}>{w.vocabTips}</T>
              </View>
              <View style={styles.line}>
                <T size={14} style={{ flex: 1 }}>{tr('Fixes you said right')}</T>
                <T w="semibold" size={14} color={colors.good}>{w.fixesVerified}</T>
              </View>
              <View style={styles.line}>
                <T size={14} style={{ flex: 1 }}>{tr('Paragraphs mastered')}</T>
                <T w="semibold" size={14} color={colors.gold}>{w.mastered}</T>
              </View>
            </Card>

            {w.topIssues.length ? (
              <>
                <SectionTitle>{tr('Mistakes that came up most')}</SectionTitle>
                <Card>
                  {w.topIssues.map((it, i) => (
                    <View key={i} style={[styles.line, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}>
                      <Ionicons name="alert-circle-outline" size={18} color={colors.grammar} />
                      <T size={14} style={{ flex: 1 }}>{it.issue}</T>
                      <T w="semibold" size={14} color={colors.grammar}>{tr('{n}x', { n: it.times })}</T>
                    </View>
                  ))}
                </Card>
              </>
            ) : null}
          </>
        )}
        <NextPractice title={tr('NEXT WEEK, FOCUS ON')} />
        <T size={12} color={colors.inkFaint} style={{ marginTop: 14, textAlign: 'center' }}>{tr('This report is built on this device from your saved practice. It is not sent anywhere.')}</T>
      </ScrollView>
    </Screen>
  );
}

function Tile({ icon, color, value, label, sub }: { icon: string; color: string; value: string; label: string; sub?: string }) {
  return (
    <Card style={styles.tile}>
      <Ionicons name={icon as any} size={20} color={color} />
      <T w="bold" size={22} style={{ marginTop: 4 }}>{value}</T>
      <T size={12} color={colors.inkSoft}>{label}</T>
      {sub ? <T size={11} color={colors.inkFaint}>{sub}</T> : null}
    </Card>
  );
}

/** A score this week, and the change since last week when there is one. */
function Change({ label, now, before }: { label: string; now: number | null; before: number | null }) {
  const diff = now != null && before != null ? Math.round((now - before) * 10) / 10 : null;
  return (
    <View style={styles.line}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <T w="semibold" size={14}>{now == null ? '-' : ltr(now.toFixed(1))}</T>
      {diff != null ? <Delta value={diff} good={diff > 0} /> : null}
    </View>
  );
}

/** A rate where lower is better (mistakes, fillers). */
function Rate({ label, now, before }: { label: string; now: number | null; before: number | null }) {
  const diff = now != null && before != null ? Math.round((now - before) * 10) / 10 : null;
  return (
    <View style={styles.line}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <T w="semibold" size={14}>{now == null ? '-' : ltr(now.toFixed(1))}</T>
      {diff != null ? <Delta value={diff} good={diff < 0} /> : null}
    </View>
  );
}

function Delta({ value, good }: { value: number; good: boolean }) {
  if (!value) return <T size={12} color={colors.inkFaint} style={styles.delta}>{tr('same')}</T>;
  return (
    <T w="semibold" size={12} color={good ? colors.good : colors.grammar} style={styles.delta}>
      {ltr(`${value > 0 ? '+' : ''}${value.toFixed(1)}`)}
    </T>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  tile: { flexGrow: 1, flexBasis: '45%', paddingVertical: 14, borderRadius: radius.lg },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.line },
  delta: { minWidth: 44, textAlign: 'right' },
});
