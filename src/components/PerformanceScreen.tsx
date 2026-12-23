// My performance: one card for each thing Lango really measures, with a small chart, the way a health app
// shows a week. Everything comes from the learner's own recordings (see performance.ts). Nothing is asked
// from the server, and an empty day is drawn as empty. Confidence is defined and labelled as a count of clean
// speech (see performance.ts), never as something heard in the voice.
import { SectionGuideButton } from '@/components/SectionGuide';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T, tap } from './ui';
import { ExampleBanner, ExampleDetail } from './PerformanceExample';
import { exampleData } from '@/lib/demoData';
import { arDate, dayLetter, dirIcon, isRTL, latinDate } from '@/lib/i18n';
import { dayDetail, dayStart } from '@/lib/home';
import type { Learning, Session } from '@/lib/types';
import { checked, fillerRing, mistakes, performance, type Metric, type MetricKey, type Span } from '@/lib/performance';
import { Analyzed } from './PerformanceRings';
import { PerformanceDial, type DialKey } from './PerformanceDial';
import { FeedbackCard } from './FeedbackCard';
import { ImproveCard } from './ImproveCard';
import { scoreOf } from '@/lib/score';
import { statusOf } from '@/lib/skills';
import { useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useT } from '@/lib/useT';

type Look = { title: string; icon: keyof typeof Ionicons.glyphMap; color: string; about: string; unit: 'score' | 'per100' | 'min' };
const LOOK: Record<MetricKey, Look> = {
  confidence: { title: 'Confidence', icon: 'flame', color: colors.brand, unit: 'score', about: 'Counted from your words: the fewer mistakes and filler words, the higher it is. It is not heard in your voice.' },
  overall: { title: 'Speaking score', icon: 'ribbon', color: '#B3184B', unit: 'score', about: 'The score the AI gave each recording, averaged.' },
  fluency: { title: 'Fluency', icon: 'water', color: colors.good, unit: 'score', about: 'How smoothly your sentences run, judged by the AI from your words.' },
  clarity: { title: 'Clarity', icon: 'sunny', color: colors.ink, unit: 'score', about: 'How easy your meaning is to follow, judged by the AI from your words.' },
  grammar: { title: 'Grammar', icon: 'construct', color: colors.accent, unit: 'score', about: 'How correct your sentences are, judged by the AI.' },
  vocabulary: { title: 'Vocabulary', icon: 'book', color: colors.vocab, unit: 'score', about: 'How well your words fit what you mean, judged by the AI.' },
  fillers: { title: 'Filler words', icon: 'ellipsis-horizontal-circle', color: colors.filler, unit: 'per100', about: 'Filler words in every 100 words. Fewer is better.' },
  minutes: { title: 'Speaking time', icon: 'mic', color: '#00798A', unit: 'min', about: 'Minutes you spoke in your recordings and conversations.' },
};
// The day alone: a time of day means nothing under a chart.
const day = (t: number) => (isRTL() ? arDate(new Date(t)) : latinDate(new Date(t))?.date ?? new Date(t).toLocaleDateString('en', { month: 'short', day: 'numeric' }));
const SPANS: { key: Span; label: string }[] = [{ key: 'day', label: 'Today' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }, { key: 'half', label: '6 months' }];
const NAMES = Object.fromEntries(Object.entries(LOOK).map(([key, look]) => [key, look.title])) as Record<MetricKey, string>;
// Outer ring first. Neighbours are far apart in colour, so no two rings are taken for each other.
const RINGS: DialKey[] = ['confidence', 'grammar', 'fillers', 'fluency', 'clarity'];

export default function PerformanceScreen() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const store = useStore();
  const practice = usePracticeLanguage();
  const [picked, setSpan] = useState<Span | null>(null);
  const [open, setOpen] = useState<MetricKey | null>(null);
  const [ring, setRing] = useState<DialKey | null>(null);
  // "Now" moves on each time the tab is opened, so "Today" is never yesterday.
  const [now, setNow] = useState(() => Date.now());
  // "See an example": sample data held in memory only, for someone who has nothing recorded yet.
  const [showExample, setShowExample] = useState(false);
  const example = useMemo(() => (showExample ? exampleData(now) : null), [showExample, now]);
  const scroll = useRef<ScrollViewInstance>(null);
  const toTop = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const openExample = () => { tap('medium'); setShowExample(true); setSpan('half'); setOpen('overall'); toTop(); };
  const closeExample = () => { setShowExample(false); setSpan(null); setOpen(null); setRing(null); toTop(); };
  // Leaving the tab ends the example, so it is never taken for the learner's own page later.
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    // Only the example is put away. The learner's own choice of period and ring is there when they come back.
    return () => setShowExample((was) => { if (was) { setSpan(null); setOpen(null); setRing(null); } return false; });
  }, []));
  const sessions = example?.sessions ?? store.sessions;
  const learning = example?.learning ?? store.learning;
  const target = example ? 'en' : practice.target;
  // Sessions change after this screen first opened: count up to the newest one.
  const until = Math.max(now, sessions[0]?.createdAt || 0);
  const own = useMemo(() => sessions.filter((s) => (s.source === 'voice' || s.source === 'talk') && (s.target || 'en') === target), [sessions, target]);
  // Today first when something was said today; otherwise the week, so the page does not open empty.
  const span: Span = picked ?? (own.some((s) => s.createdAt >= dayStart(until)) ? 'day' : 'week');
  const metrics = useMemo(() => performance(sessions, until, span, target), [sessions, until, span, target]);
  const score = useMemo(() => scoreOf(learning, statusOf, target), [learning, target]);
  const totals = useMemo(() => checked(sessions, until, span, target), [sessions, until, span, target]);
  const filler = useMemo(() => fillerRing(sessions, until, span, target), [sessions, until, span, target]);
  const found = useMemo(() => mistakes(sessions, until, span, target), [sessions, until, span, target]);
  const any = own.length > 0;

  return (
    <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: 32, width: '100%', maxWidth: 720, alignSelf: 'center' }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T w="extrabold" size={27} style={{ flex: 1, lineHeight: 34 }} accessibilityRole="header">{t('My performance')}</T>
        <SectionGuideButton section="performance" />
      </View>
      {example ? <ExampleBanner onClose={closeExample} /> : null}
      <View style={styles.spans} accessibilityRole="tablist">
        {SPANS.map((x) => (
          <Pressable key={x.key} onPress={() => { tap(); setSpan(x.key); }} accessibilityRole="button" accessibilityState={{ selected: span === x.key }} style={[styles.span, span === x.key && styles.spanOn]}>
            <T w="semibold" size={13} color={span === x.key ? colors.ink : colors.inkSoft}>{t(x.label)}</T>
          </Pressable>
        ))}
      </View>

      {!any ? (
        <View style={[styles.card, { alignItems: 'center', paddingVertical: 24 }]}>
          <Ionicons name="stats-chart" size={34} color={colors.brand} />
          <T w="semibold" size={16} style={{ marginTop: 10, textAlign: 'center' }}>{t('Nothing to show yet')}</T>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{t('Record yourself speaking, and your charts start here.')}</T>
          <Button label={t('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          <Button label={t('See an example')} icon="eye" variant="secondary" onPress={openExample} style={{ marginTop: 10, alignSelf: 'stretch' }} />
        </View>
      ) : (
        <>
          <PerformanceDial
            rows={RINGS.map((key) => {
              if (key === 'fillers') return { key, title: LOOK.fillers.title, color: LOOK.fillers.color, ring: filler.score, value: filler.said, unit: t('said'), change: null };
              const m = metrics.find((x) => x.key === key)!;
              return { key, title: LOOK[key].title, color: LOOK[key].color, ring: m.value, value: m.value, unit: '/10', change: m.change };
            })}
            open={ring}
            onOpen={setRing}
            found={found}
            target={target}
            example={!!example}
            note={t('The filler words ring is fuller when you say fewer. Confidence is counted from your words, not heard in your voice.')}
          />
          <FeedbackCard sessions={sessions} learning={learning} now={until} span={span} target={target} names={NAMES} />
          {example ? null : <ImproveCard target={target} now={until} />}
          <Analyzed checked={totals} />
          {example ? null : <DailyCard sessions={sessions} learning={learning} now={until} onOpen={() => { tap(); router.push('/daily'); }} />}
          {metrics.map((m) => <Card key={m.key} m={m} span={span} open={open === m.key} onPress={() => { tap(); setOpen(open === m.key ? null : m.key); }} />)}
        </>
      )}

      {example ? <ExampleDetail trends={example.trends} /> : null}

      <Pressable onPress={example ? undefined : () => { tap(); router.push('/mistakes'); }} accessibilityRole={example ? undefined : 'button'} style={[styles.card, styles.row]}>
        <View style={[styles.dot, { backgroundColor: colors.goldSoft }]}><Ionicons name="trophy" size={20} color={colors.gold} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={15}>{t(score.league)} · {t('{n} points', { n: score.points })}</T>
          <T size={13} color={colors.inkSoft}>{t('Mistakes mastered: {n}', { n: score.mastered })}</T>
        </View>
      </Pressable>
      {example ? (
        <Button label={t('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16 }} />
      ) : any ? (
        <Pressable onPress={openExample} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 8, padding: 10 }}>
          <T w="semibold" size={13} color={colors.brand}>{t('See an example with sample data')}</T>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

/** Today's report in short, from saved recordings only; a tap opens the whole day. */
function DailyCard({ sessions, learning, now, onOpen }: { sessions: Session[]; learning: Learning; now: number; onOpen: () => void }) {
  const { t } = useT();
  const d = useMemo(() => dayDetail(sessions, learning, dayStart(now)), [sessions, learning, now]);
  const words = d.sessions.reduce((a, x) => a + x.wordCount, 0);
  const fillers = d.sessions.reduce((a, x) => a + x.analysis.fillers.reduce((y, f) => y + (f.count || 0), 0), 0);
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.daily, { opacity: pressed ? 0.9 : 1 }]}>
      <View style={styles.dailyIcon}><Ionicons name="today" size={20} color={colors.white} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={16}>{t('Daily report')}</T>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>
          {d.sessions.length
            ? `${t('Words spoken')}: ${words} · ${t('Filler Words')}: ${fillers} · ${t('Sessions')}: ${d.sessions.length}`
            : t('Nothing recorded today yet.')}
        </T>
      </View>
      <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
    </Pressable>
  );
}

function Card({ m, span, open, onPress }: { m: Metric; span: Span; open: boolean; onPress: () => void }) {
  const { t } = useT();
  const look = LOOK[m.key];
  const unit = look.unit === 'score' ? t('out of 10') : look.unit === 'min' ? t('minutes') : t('per 100 words');
  const value = m.value == null ? '-' : String(m.value);
  const changed = m.change != null && m.change !== 0;
  const top = look.unit === 'score' ? 10 : Math.max(1, ...m.bars.map((b) => b.value || 0));
  const tall = open ? 110 : 44;
  const when = (from: number) => (span === 'week' ? dayLetter(new Date(from).getDay()) : day(from));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${t(look.title)}: ${value} ${unit}${changed ? `, ${m.change! > 0 ? '+' : ''}${m.change}` : ''}`}
      style={styles.card}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={look.icon} size={17} color={look.color} />
        <T w="bold" size={14} color={look.color} style={{ flex: 1 }}>{t(look.title)}</T>
        {changed ? (
          <View style={[styles.change, { backgroundColor: m.better ? colors.goodSoft : colors.grammarSoft }]}>
            <Ionicons name={m.change! > 0 ? 'arrow-up' : 'arrow-down'} size={12} color={m.better ? colors.good : colors.grammar} />
            <T w="bold" size={12} color={m.better ? colors.good : colors.grammar}>{Math.abs(m.change!)}</T>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 6 }}>
        <T w="extrabold" size={28} style={{ lineHeight: 34 }}>{value}</T>
        <T size={12} color={colors.inkSoft}>{unit}</T>
      </View>
      {span === 'day' ? null : <View style={[styles.chart, { height: tall, gap: span === 'week' ? 8 : 2 }]} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {m.bars.map((b) => (
          <View key={b.from} style={{ flex: 1, justifyContent: 'flex-end', height: tall }}>
            <View style={b.value == null ? styles.none : [styles.bar, { height: Math.max(4, (b.value / top) * tall), backgroundColor: look.color }]} />
          </View>
        ))}
      </View>}
      {span === 'day' ? null : span === 'week' ? (
        <View style={[styles.chart, { gap: 8, marginTop: 4 }]}>
          {m.bars.map((b) => <T key={b.from} size={11} color={colors.inkFaint} style={{ flex: 1, textAlign: 'center' }}>{when(b.from)}</T>)}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
          <T size={11} color={colors.inkFaint}>{when(m.bars[0].from)}</T>
          <T size={11} color={colors.inkFaint}>{when(m.bars[m.bars.length - 1].from)}</T>
        </View>
      )}
      {open ? (
        <View style={{ marginTop: 10 }}>
          <T size={13} color={colors.inkSoft} style={{ lineHeight: 20 }}>{t(look.about)}</T>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('The period before: {n}', { n: m.before == null ? '-' : m.before })}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  daily: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dailyIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  spans: { flexDirection: 'row', backgroundColor: '#E6E6EE', borderRadius: 14, padding: 3, marginTop: 12 },
  span: { flexGrow: 1, paddingHorizontal: 6, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  spanOn: { backgroundColor: colors.card },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 3 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 10 },
  bar: { borderRadius: 4, alignSelf: 'center', width: '100%', maxWidth: 22 },
  none: { height: 3, borderRadius: 2, backgroundColor: colors.line, alignSelf: 'center', width: '100%', maxWidth: 22 },
});
