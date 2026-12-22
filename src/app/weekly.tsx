// Weekly report: the last seven days next to the seven before, built only from saved sessions and saved
// practice answers (src/lib/week.ts). Four things are kept apart: how many times something was heard,
// how often per 1,000 words, what was practised right, and what still needs work. With no earlier
// week there is no comparison; with too few words there is no rate.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtDay, tap } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { NextPractice } from '@/components/NextPractice';
import { useStore } from '@/lib/store';
import { mistakesIn, shownStatus } from '@/lib/skills';
import { skillTitle, statusLook } from '@/lib/skillText';
import { weekReport, type Issue, type RateLine, type Repeated, type ScoreKey } from '@/lib/week';
import { colors, radius, space } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { dirIcon, ltr } from '@/lib/i18n';

const SKILL_NAMES: Record<ScoreKey, string> = { grammar: 'Grammar', vocabulary: 'Vocabulary', fluency: 'Fluency', clarity: 'Clarity' };
const ISSUE: Record<Issue, { count: string; rate: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  fillers: { count: 'Filler words', rate: 'Filler words per 1,000 words', color: colors.filler, icon: 'ellipsis-horizontal-circle' },
  grammar: { count: 'Grammar issues', rate: 'Grammar issues per 1,000 words', color: colors.grammar, icon: 'alert-circle' },
  vocabulary: { count: 'Word-choice issues', rate: 'Word-choice issues per 1,000 words', color: colors.vocab, icon: 'swap-horizontal' },
  pronunciation: { count: 'Pronunciation notes', rate: 'Pronunciation notes per 1,000 words', color: colors.pron, icon: 'volume-medium' },
};
const num = (n: number) => ltr(n.toLocaleString('en-US'));
const LIST = 5;

export default function Weekly() {
  const { ready, sessions, mastery, learning } = useStore();
  const router = useRouter();
  const { t } = useT();
  const [now] = useState(() => Date.now());
  const w = useMemo(() => weekReport(sessions, learning, mastery, now, mistakesIn), [sessions, learning, mastery, now]);
  if (!ready) return <Loading />;
  const cur = w.now;
  const prev = w.before;
  const mins = Math.round(cur.seconds / 60);
  const time = (sec: number) => (sec >= 60 ? t('{n} min', { n: Math.round(sec / 60) }) : ltr(`${sec}s`));
  const openSkill = (id: string) => router.push({ pathname: '/skill', params: { id } });
  const empty = cur.sessions === 0 && cur.practiced === 0;
  const counted = (['fillers', 'grammar', 'vocabulary', 'pronunciation'] as Issue[]).filter((k) => k !== 'pronunciation' || cur.count.pronunciation > 0);
  const anyCorrected = w.corrected.length > 0 || w.fixesVerified > 0 || w.usedRight > 0 || w.paragraphsMastered > 0 || w.mastered.length > 0;
  const beforeLine = t(prev.sessions === 1 ? 'The week before: 1 session, {w} words spoken.' : 'The week before: {n} sessions, {w} words spoken.', { n: prev.sessions, w: num(prev.words) });

  return (
    <Screen>
      <Header title={t('Weekly report')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <ScrollView contentContainerStyle={styles.page}>
        <T size={13} color={colors.inkSoft}>{t('{from} to {to}', { from: fmtDay(cur.from), to: fmtDay(now) })}</T>
        {empty ? (
          <Card style={{ marginTop: 14, alignItems: 'center', paddingVertical: 26 }}>
            <Ionicons name="calendar-outline" size={32} color={colors.inkFaint} />
            <T w="semibold" size={16} style={{ marginTop: 8, textAlign: 'center' }}>{t('No practice in the last 7 days')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{t('Your report fills in as you practice. One short session is enough to start.')}</T>
            {w.hasBefore ? <T size={13} color={colors.inkSoft} style={{ marginTop: 10, textAlign: 'center' }}>{beforeLine}</T> : null}
            <Button label={t('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          </Card>
        ) : (
          <>
            {/* What happened, in one sentence */}
            <View style={styles.lead}>
              <T w="semibold" size={17} style={{ lineHeight: 25 }}>
                {cur.spokenSessions > 0
                  ? t(cur.spokenSessions === 1 ? 'This week you spoke {w} words in 1 session.' : 'This week you spoke {w} words across {n} sessions.', { w: num(cur.words), n: cur.spokenSessions })
                  : cur.sessions > 0 ? t('This week you practised in writing, without a recording.') : t('This week you practised your mistakes, without a new recording.')}
              </T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>
                {w.hasBefore ? beforeLine : t('This is your first week in the report, so these are your starting numbers. Next week they get a comparison.')}
              </T>
            </View>

            <View style={styles.grid}>
              <Tile icon="chatbubble-outline" color={colors.filler} value={num(cur.words)} label={t('Words spoken')} sub={w.hasBefore ? t('{x} last week', { x: num(prev.words) }) : undefined} />
              <Tile icon="time-outline" color={colors.violet1} value={mins ? t('{n} min', { n: mins }) : ltr(`${cur.seconds}s`)} label={t('Speaking time')} sub={w.hasBefore ? t('{x} last week', { x: time(prev.seconds) }) : undefined} />
              <Tile icon="mic" color={colors.brand} value={num(cur.sessions)} label={t('Sessions')} sub={[cur.typedSessions ? t('{n} typed', { n: cur.typedSessions }) : '', w.hasBefore ? t('{x} last week', { x: num(prev.sessions) }) : ''].filter(Boolean).join(' · ') || undefined} />
              <Tile icon="calendar" color={colors.good} value={ltr(`${cur.days}/7`)} label={t('Days practiced')} sub={w.hasBefore ? t('{x} last week', { x: ltr(`${prev.days}/7`) }) : undefined} />
            </View>

            {/* 1. Total occurrences */}
            <SectionTitle>{t('Total occurrences')}</SectionTitle>
            <Card>
              {cur.analysed > 0 ? (
                <>
                  {counted.map((k, i) => (
                    <View key={k} style={[styles.line, i === 0 && styles.first]}>
                      <Ionicons name={ISSUE[k].icon} size={18} color={ISSUE[k].color} />
                      <T size={14} style={{ flex: 1 }}>{t(ISSUE[k].count)}</T>
                      <T w="semibold" size={15}>{num(cur.count[k])}</T>
                    </View>
                  ))}
                  <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>
                    {t(cur.analysed === 1 ? 'Counted in the 1 session the coach analysed this week ({w} words).' : 'Counted in the {n} sessions the coach analysed this week ({w} words).', { n: cur.analysed, w: num(cur.analysedWords) })}
                  </T>
                </>
              ) : (
                <T size={13} color={colors.inkSoft}>{t('No session was analysed by the coach this week, so there is nothing to count yet.')}</T>
              )}
            </Card>
            {w.repeated.length ? (
              <Card style={{ marginTop: space.md }}>
                <T w="semibold" size={14} color={colors.inkSoft} style={{ marginBottom: 8 }}>{t('Most repeated this week')}</T>
                {w.repeated.slice(0, 3).map((x) => <Mistake key={x.id} x={x} onOpen={openSkill} t={t} mark />)}
              </Card>
            ) : null}

            {/* 2. Frequency rates */}
            <SectionTitle>{t('How often')}</SectionTitle>
            <Card>
              <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{t('Per 1,000 words, so a long week and a short week compare fairly. Lower is better.')}</T>
              {w.rates.map((r) => <RateRow key={r.key} r={r} hasBefore={w.hasBefore} t={t} />)}
              {!w.hasBefore ? <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>{t('No earlier week to compare with yet.')}</T> : null}
            </Card>

            <SectionTitle>{t('Skills this week')}</SectionTitle>
            <Card>
              <Change label={t('Overall')} now={cur.overall} before={prev.overall} first t={t} />
              {(Object.keys(SKILL_NAMES) as ScoreKey[]).map((k) => <Change key={k} label={t(SKILL_NAMES[k])} now={cur.scores[k]} before={prev.scores[k]} t={t} />)}
              {!w.hasBefore ? <T size={12} color={colors.inkFaint} style={{ marginTop: 6 }}>{t('Practice again next week to see how each skill changes.')}</T> : null}
            </Card>

            {/* 3. Successfully corrected */}
            <SectionTitle>{t('Successfully corrected')}</SectionTitle>
            <Card>
              {anyCorrected || cur.practiced > 0 ? (
                <>
                  <Count label={t('Practice answers right')} value={ltr(`${cur.practicedRight}/${cur.practiced}`)} first />
                  <Count label={t('Fixes you said right')} value={num(w.fixesVerified)} />
                  <Count label={t('Used right in a real recording')} value={num(w.usedRight)} />
                  <Count label={t('Paragraphs mastered')} value={num(w.paragraphsMastered)} color={colors.gold} />
                  <Count label={t('Mistakes mastered')} value={num(w.mastered.length)} color={colors.good} />
                  {w.corrected.slice(0, LIST).map((c) => {
                    const look = statusLook(shownStatus(c.skill, now));
                    return (
                      <Pressable key={c.skill.id} onPress={() => { tap(); openSkill(c.skill.id); }} style={({ pressed }) => [styles.line, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button">
                        <Ionicons name="checkmark-circle" size={18} color={colors.good} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T size={14} numberOfLines={1} content>{skillTitle(c.skill)}</T>
                          <T size={12} color={colors.inkFaint}>{t('{right} of {n} answers right this week', { right: c.right, n: c.tries })}</T>
                        </View>
                        <View style={[styles.chip, { backgroundColor: look.bg }]}><T w="semibold" size={11} color={look.color}>{look.text}</T></View>
                      </Pressable>
                    );
                  })}
                </>
              ) : (
                <T size={13} color={colors.inkSoft}>{t('Nothing practised right this week yet. Practice one of the mistakes below and it moves here.')}</T>
              )}
            </Card>

            {/* 4. Still to improve */}
            <SectionTitle>{t('Still to improve')}</SectionTitle>
            <Card>
              {w.still.length ? (
                <>
                  <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{t('Heard this week and not yet practised right.')}</T>
                  {w.still.slice(0, LIST).map((x) => <Mistake key={x.id} x={x} onOpen={openSkill} t={t} />)}
                </>
              ) : (
                <T size={13} color={colors.inkSoft}>{t(w.repeated.length ? 'Every mistake heard this week was also practised right. Well done.' : 'No recurring mistake was heard this week.')}</T>
              )}
            </Card>
          </>
        )}
        <NextPractice title={t('NEXT WEEK, FOCUS ON')} />
        <T size={12} color={colors.inkFaint} style={{ marginTop: 14, textAlign: 'center' }}>{t('This report is built on this device from your saved practice. It is not sent anywhere.')}</T>
      </ScrollView>
    </Screen>
  );
}

type Tr = (s: string, vars?: Record<string, string | number>) => string;

function Tile({ icon, color, value, label, sub }: { icon: keyof typeof Ionicons.glyphMap; color: string; value: string; label: string; sub?: string }) {
  return (
    <Card style={styles.tile}>
      <Ionicons name={icon} size={20} color={color} />
      <T w="bold" size={22} style={{ marginTop: 4 }} numberOfLines={1}>{value}</T>
      <T size={12} color={colors.inkSoft}>{label}</T>
      {sub ? <T size={11} color={colors.inkFaint}>{sub}</T> : null}
    </Card>
  );
}

function Count({ label, value, color, first }: { label: string; value: string; color?: string; first?: boolean }) {
  return (
    <View style={[styles.line, first && styles.first]}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <T w="semibold" size={14} color={color}>{value}</T>
    </View>
  );
}

/** One mistake heard this week: how many times, and (with `mark`) whether it was practised right. */
function Mistake({ x, onOpen, t, mark }: { x: Repeated; onOpen: (id: string) => void; t: Tr; mark?: boolean }) {
  const done = !!mark && x.practicedRight;
  const body = (
    <>
      <Ionicons name={done ? 'checkmark-circle' : 'alert-circle-outline'} size={18} color={done ? colors.good : colors.grammar} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} numberOfLines={1} content>{skillTitle(x.title)}</T>
        {mark ? <T size={12} color={colors.inkFaint}>{t(x.practicedRight ? 'Practised right this week' : 'Still to improve')}</T> : null}
      </View>
      <T w="semibold" size={14} color={colors.grammar}>{t('{n}x', { n: x.times })}</T>
      {x.skill ? <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} /> : null}
    </>
  );
  if (!x.skill) return <View style={styles.line}>{body}</View>;
  return (
    <Pressable onPress={() => { tap(); onOpen(x.id); }} style={({ pressed }) => [styles.line, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button">
      {body}
    </Pressable>
  );
}

/** A rate where lower is better, in words: "18 last week, 12 this week". */
function RateRow({ r, hasBefore, t }: { r: RateLine; hasBefore: boolean; t: Tr }) {
  const both = hasBefore && r.now != null && r.before != null;
  const diff = both ? Math.round(((r.now as number) - (r.before as number)) * 10) / 10 : 0;
  const text = r.now == null
    ? t('Not enough words this week to say')
    : both ? t('{before} last week, {now} this week', { before: ltr(String(r.before)), now: ltr(String(r.now)) })
    : t('{now} this week', { now: ltr(String(r.now)) });
  return (
    <View style={styles.line}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14}>{t(ISSUE[r.key].rate)}</T>
        <T w="semibold" size={13} color={r.now == null ? colors.inkFaint : colors.ink}>{text}</T>
      </View>
      {both ? (
        diff ? <Ionicons name={diff < 0 ? 'trending-down' : 'trending-up'} size={20} color={diff < 0 ? colors.good : colors.grammar} accessibilityLabel={t(diff < 0 ? 'Lower than last week' : 'Higher than last week')} />
          : <T size={12} color={colors.inkFaint}>{t('same')}</T>
      ) : null}
    </View>
  );
}

/** A score this week, and the change since last week when there is one. */
function Change({ label, now, before, first, t }: { label: string; now: number | null; before: number | null; first?: boolean; t: Tr }) {
  const diff = now != null && before != null ? Math.round((now - before) * 10) / 10 : null;
  return (
    <View style={[styles.line, first && styles.first]}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <T w="semibold" size={14}>{now == null ? '-' : ltr(now.toFixed(1))}</T>
      {diff == null ? null : !diff ? <T size={12} color={colors.inkFaint} style={styles.delta}>{t('same')}</T> : (
        <T w="semibold" size={12} color={diff > 0 ? colors.good : colors.grammar} style={styles.delta}>{ltr(`${diff > 0 ? '+' : ''}${diff.toFixed(1)}`)}</T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' },
  lead: { marginTop: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  tile: { flexGrow: 1, flexBasis: '45%', paddingVertical: 14, borderRadius: radius.lg },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.line },
  first: { borderTopWidth: 0, paddingTop: 0 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  delta: { minWidth: 44, textAlign: 'right' },
});
