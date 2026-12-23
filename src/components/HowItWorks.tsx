// How Lango works, in four pages: the Live Coach listens to your everyday conversations once you turn it on
// (three moving scenes on the first page: a meeting, a friend, a sales call, then an example), the weekly report
// shows what your words reveal, your mistakes become lessons, and your growth is tracked over time.
// A fifth page closes it: the Lango mark and slogan, with the idea in a few moving words (IntroSlogan).
// Every page has its own animated illustration, built from views (no images or video). The illustrations
// are clearly marked as examples: they show how the app works, never the learner's own data.
// Only the page on screen animates. With reduced motion on, every illustration shows its finished state.
// The layout follows the width of the screen the intro is shown in (on a laptop that is the phone frame),
// never the browser window, so a narrow frame always gets the one-column layout.
import { useEffect, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T, tap } from './ui';
import { colors, radius, shadowLg } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { dirIcon } from '@/lib/i18n';
import { IntroSlogan } from './IntroSlogan';
import { IntroScene, SCENES } from './IntroScenes';

const NATIVE = Platform.OS !== 'web';

type Page = {
  key: 'coach' | 'report' | 'lessons' | 'growth';
  label: string;
  title: string;
  body: string;
  message: string;
  icon: keyof typeof Ionicons.glyphMap;
  bg: [string, string];
  accent: string;
};

export const INTRO_PAGES: Page[] = [
  {
    key: 'coach',
    label: 'Live Coach',
    title: 'Your everyday conversations are where improvement begins.',
    body: 'Turn on your Live Coach once. It listens to your meetings, your calls and your everyday conversations, and Lango turns them into your weekly report.',
    message: 'No need to press Record for every conversation. You turn it on, and off, when you choose.',
    icon: 'mic',
    bg: ['#FFF1F5', '#FCE4EC'],
    accent: colors.brand,
  },
  {
    key: 'report',
    label: 'Weekly report',
    title: 'Discover what your words reveal.',
    body: 'Every week, Lango turns your conversations into personalized insights and shows you exactly what you can improve.',
    message: 'Know how you communicate, not just how much you speak.',
    icon: 'stats-chart',
    bg: ['#FFF6EA', '#FDEBD3'],
    accent: '#E07800',
  },
  {
    key: 'lessons',
    label: 'Your lessons',
    title: 'Your mistakes become your lessons.',
    body: 'Listen to your mistakes, understand why they happen, and practice the things you struggle with most.',
    message: 'Don\'t just see your mistakes. Practice until you improve.',
    icon: 'school',
    bg: ['#F1F2FF', '#E3E6FD'],
    accent: colors.accent,
  },
  {
    key: 'growth',
    label: 'Your growth',
    title: 'See how far your voice can take you.',
    body: 'Track your progress over time, celebrate your improvements, and build stronger communication habits with every session.',
    message: 'Speak more. Learn from your mistakes. Become a more confident communicator.',
    icon: 'trending-up',
    bg: ['#EAF8F1', '#D9F2E5'],
    accent: '#14995A',
  },
];

/* ------------------------------------------------------------------ */
/* Small animation helpers                                             */
/* ------------------------------------------------------------------ */

/** Counts up from 0 to `max`, one step every `ms`, while `run` is true. Reduced motion jumps to the end. */
function useStage(max: number, ms: number, run: boolean, reduced: boolean) {
  // Each illustration mounts fresh when its page opens, so the count always starts at 0.
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduced || !run) return;
    let v = 0;
    const id = setInterval(() => {
      v += 1;
      setN(v);
      if (v >= max) clearInterval(id);
    }, ms);
    return () => clearInterval(id);
  }, [run, reduced, max, ms]);
  return reduced ? max : n;
}

/** Steps through 0..count-1 and starts again, one step every `ms`. Reduced motion shows the last step. */
function useCycle(count: number, ms: number, run: boolean, reduced: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduced || !run) return;
    const id = setInterval(() => setN((v) => (v + 1) % count), ms);
    return () => clearInterval(id);
  }, [run, reduced, count, ms]);
  return reduced ? count - 1 : n;
}

/** A value that runs once from 0 to 1. */
function useOnce(run: boolean, reduced: boolean, duration: number, delay = 0) {
  const [v] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    if (!run) return;
    const a = Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [run, reduced, duration, delay, v]);
  return v;
}

/** A value that loops from 0 to 1 while `run` is true. */
function useLoop(run: boolean, duration: number) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!run) { v.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [run, duration, v]);
  return v;
}

/** Fades and rises in when `on` turns true. */
function Appear({ on, children, style, reduced, from = 10 }: { on: boolean; children: React.ReactNode; style?: object; reduced: boolean; from?: number }) {
  const [v] = useState(() => new Animated.Value(on || reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) { v.setValue(on ? 1 : 0); return; }
    Animated.spring(v, { toValue: on ? 1 : 0, friction: 8, tension: 70, useNativeDriver: NATIVE }).start();
  }, [on, reduced, v]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** A number that counts up to `to` in about a second. */
function Count({ to, run, reduced, decimals = 0, style, size, color, w = 'extrabold' }: { to: number; run: boolean; reduced: boolean; decimals?: number; style?: object; size: number; color: string; w?: 'bold' | 'extrabold' | 'semibold' }) {
  const steps = 18;
  const n = useStage(steps, 55, run, reduced);
  const v = (to * n) / steps;
  return <T w={w} size={size} color={color} style={[{ fontVariant: ['tabular-nums'] }, style]}>{decimals ? v.toFixed(decimals) : Math.round(v).toString()}</T>;
}

function ExampleTag({ dark }: { dark?: boolean }) {
  const { t } = useT();
  return (
    <View style={[styles.example, dark && { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
      <T w="semibold" size={10} color={dark ? 'rgba(255,255,255,0.85)' : colors.inkSoft}>{t('EXAMPLE')}</T>
    </View>
  );
}

/** One word of an example sentence, marked when `on`. */
function Mark({ text, on, color, bg }: { text: string; on: boolean; color: string; bg: string }) {
  return <T w={on ? 'semibold' : 'regular'} size={13} color={on ? color : 'rgba(255,255,255,0.92)'} style={on ? { backgroundColor: bg, borderRadius: 4 } : null}>{text}</T>;
}

/* ------------------------------------------------------------------ */
/* Page 1: the Live Coach in your day, then what Lango makes of it     */
/* ------------------------------------------------------------------ */

const LINES: { who: 'you' | 'team'; parts: { text: string; kind?: 'filler' | 'grammar' | 'vocab' }[] }[] = [
  { who: 'you', parts: [{ text: 'So ' }, { text: 'basically', kind: 'filler' }, { text: ', the launch moved to Friday.' }] },
  { who: 'team', parts: [{ text: 'Are the tests ready?' }] },
  { who: 'you', parts: [{ text: 'We ' }, { text: 'was', kind: 'grammar' }, { text: ' ready, but we need to ' }, { text: 'discuss about', kind: 'vocab' }, { text: ' the budget.' }] },
];
const KIND_STYLE = {
  filler: { color: '#FFD84D', bg: 'rgba(245,188,0,0.24)', label: 'Filler word' },
  grammar: { color: '#FF7A7C', bg: 'rgba(229,56,59,0.25)', label: 'Grammar' },
  vocab: { color: '#7DB9FF', bg: 'rgba(30,136,229,0.25)', label: 'Word choice' },
} as const;
const VOICE = [0.35, 0.7, 1, 0.55, 0.85, 0.4, 0.95, 0.6, 0.8, 0.3, 0.75, 0.5];

/** The recording time, counting on its own so the rest of the picture does not redraw with it. */
function Clock({ run, reduced }: { run: boolean; reduced: boolean }) {
  const sec = useStage(14, 250, run, reduced);
  return <T w="semibold" size={12} color="rgba(255,255,255,0.7)" style={{ fontVariant: ['tabular-nums'] }}>{`0:${String(sec * 3).padStart(2, '0')}`}</T>;
}

/** Which part of the first page's picture is showing: the three everyday scenes, then the example. Tap to see one again. */
function ArtSteps({ step, onPick }: { step: number; onPick: (k: number) => void }) {
  return (
    <View style={styles.artSteps}>
      {[...SCENES.map((x) => x.icon), 'analytics' as const].map((icon, k) => (
        <Pressable key={icon} onPress={() => { tap(); onPick(k); }} hitSlop={10} style={[styles.artStep, k === step && { backgroundColor: colors.brand }]}>
          <Ionicons name={icon} size={12} color={k === step ? colors.white : 'rgba(255,255,255,0.7)'} />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The first page's picture, all on this one page: a meeting, a talk with a friend, a sales call (Lango
 * listening in each), then an example of what Lango shows afterwards. With reduced motion it opens on the
 * example and nothing moves by itself; the small icons still lead to each picture.
 */
function CoachArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const [at, setAt] = useState(0);
  // The pictures change by themselves, round and round: three moments of a day, then the example. The
  // example stays long enough to play to its end. Picking one by hand stops the turning, so it can be read.
  // With reduced motion they still change, without any movement.
  const [picked, setPicked] = useState(false);
  const pick = (k: number) => { setPicked(true); setAt(k); };
  useEffect(() => {
    if (!run || picked) return;
    const id = setTimeout(() => setAt((v) => (v + 1) % (SCENES.length + 1)), at >= SCENES.length ? 7500 : reduced ? 4500 : 3800);
    return () => clearTimeout(id);
  }, [run, reduced, picked, at]);
  if (at >= SCENES.length) return <ExampleArt key="example" run={run} reduced={reduced} steps={<ArtSteps step={at} onPick={pick} />} />;
  return (
    <LinearGradient colors={['#161B33', '#232A4D']} style={[styles.art, styles.artDark, { minHeight: 360 }]}>
      <ExampleTag dark />
      <ArtSteps step={at} onPick={pick} />
      <View style={{ alignSelf: 'stretch', marginTop: 26, flex: 1, justifyContent: 'center' }}>
        <IntroScene key={at} scene={SCENES[at].key} run={!reduced} />
      </View>
    </LinearGradient>
  );
}

function ExampleArt({ run, reduced, steps }: { run: boolean; reduced: boolean; steps: React.ReactNode }) {
  const { t } = useT();
  // 0-2: the conversation appears line by line. 3: recording stopped. 4: the analysis marks the words.
  const stage = useStage(5, 900, run, reduced);
  const pulse = useLoop(run && !reduced && stage < 3, 1200);
  const wave = useLoop(run && !reduced && stage < 3, 900);
  const stopped = stage >= 3;
  const marked = stage >= 4;
  return (
    <LinearGradient colors={['#161B33', '#232A4D']} style={[styles.art, styles.artDark, { minHeight: 360 }]}>
      <ExampleTag dark />
      {steps}
      {/* The recording bar: always on screen while recording, with the time and the stop button. */}
      <View style={styles.recBar}>
        <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
          {!stopped ? <Animated.View style={[styles.recHalo, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }] }]} /> : null}
          <View style={[styles.recDot, stopped && { backgroundColor: 'rgba(255,255,255,0.5)' }]} />
        </View>
        <T w="semibold" size={12} color={colors.white}>{t(stopped ? 'Stopped' : 'Recording')}</T>
        <Clock run={run} reduced={reduced} />
        <View style={{ flex: 1 }} />
        <View style={[styles.stopPill, stopped && { backgroundColor: 'rgba(255,255,255,0.12)' }]}>
          <Ionicons name={stopped ? 'checkmark' : 'stop'} size={11} color={colors.white} />
          <T w="semibold" size={11} color={colors.white}>{t(stopped ? 'Saved' : 'Stop')}</T>
        </View>
      </View>

      {/* The people in the meeting. You are speaking. */}
      <View style={styles.people}>
        <View style={[styles.person, { borderColor: !stopped ? colors.brand : 'transparent' }]}>
          <View style={[styles.avatar, { backgroundColor: colors.brand }]}><Ionicons name="person" size={18} color={colors.white} /></View>
          <T w="semibold" size={11} color={colors.white}>{t('You')}</T>
          <View style={styles.voice}>
            {VOICE.map((h, k) => (
              <Animated.View key={k} style={[styles.voiceBar, { transform: [{ scaleY: reduced || stopped ? h * 0.5 : wave.interpolate({ inputRange: [0, 0.5, 1], outputRange: [h, 0.25 + ((k * 7) % 10) / 14, h] }) }] }]} />
            ))}
          </View>
        </View>
        <View style={styles.person}>
          <View style={{ flexDirection: 'row' }}>
            {['#1E88E5', '#22B55E', '#F5B400'].map((c, k) => (
              <View key={c} style={[styles.avatar, { backgroundColor: c, width: 28, height: 28, marginLeft: k ? -8 : 0, borderWidth: 2, borderColor: '#232A4D' }]} />
            ))}
          </View>
          <T w="semibold" size={11} color={colors.white}>{t('Team')}</T>
          <T size={10} color="rgba(255,255,255,0.65)" style={{ textAlign: 'center' }}>{t('Everyone knows')}</T>
        </View>
      </View>

      {/* The conversation, then the analysis after the stop. */}
      <View style={{ alignSelf: 'stretch', gap: 6, marginTop: 10 }}>
        {LINES.map((l, k) => (
          <Appear key={k} on={stage > k || reduced} reduced={reduced} style={[styles.line, l.who === 'you' ? styles.lineYou : styles.lineTeam]}>
            <T size={13} color={colors.white}>
              {l.parts.map((p, j) => (p.kind && l.who === 'you'
                ? <Mark key={j} text={p.text} on={marked} color={KIND_STYLE[p.kind].color} bg={KIND_STYLE[p.kind].bg} />
                : <T key={j} size={13} color="rgba(255,255,255,0.92)">{p.text}</T>))}
            </T>
          </Appear>
        ))}
      </View>
      <Appear on={marked} reduced={reduced} style={styles.kinds}>
        {(['filler', 'grammar', 'vocab'] as const).map((k) => (
          <View key={k} style={[styles.kind, { backgroundColor: KIND_STYLE[k].bg }]}>
            <View style={[styles.kindDot, { backgroundColor: KIND_STYLE[k].color }]} />
            <T w="semibold" size={11} color={colors.white}>{t(KIND_STYLE[k].label)}</T>
          </View>
        ))}
      </Appear>
    </LinearGradient>
  );
}

/* ------------------------------------------------------------------ */
/* Page 2: the weekly report                                           */
/* ------------------------------------------------------------------ */

const TILES: { label: string; value: number; before?: number; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Filler words', value: 400, before: 520, color: colors.filler, bg: colors.fillerSoft, icon: 'chatbubble-ellipses' },
  { label: 'Grammar patterns', value: 35, color: colors.grammar, bg: colors.grammarSoft, icon: 'construct' },
  { label: 'Word choices', value: 18, color: colors.vocab, bg: colors.vocabSoft, icon: 'swap-horizontal' },
  { label: 'Pronunciation tips', value: 12, color: colors.pron, bg: colors.pronSoft, icon: 'volume-high' },
];
const DAYS = [0.45, 0.8, 0.3, 0.95, 0.6, 0.2, 0.7];
const FILLERS = [{ w: 'um', n: 142 }, { w: 'like', n: 96 }, { w: 'basically', n: 61 }];

function ReportArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const { t } = useT();
  const stage = useStage(4, 650, run, reduced);
  const grow = useOnce(run && stage >= 2, reduced, 900);
  const cmp = useOnce(run && stage >= 3, reduced, 900);
  return (
    <View style={[styles.art, { backgroundColor: colors.card }]}>
      <ExampleTag />
      <View style={styles.reportHead}>
        <View style={[styles.reportIcon, { backgroundColor: colors.fillerSoft }]}><Ionicons name="calendar" size={16} color={colors.filler} /></View>
        <View>
          <T w="bold" size={15}>{t('Weekly report')}</T>
          <T size={11} color={colors.inkFaint}>{t('This week')}</T>
        </View>
      </View>
      <View style={styles.tiles}>
        {TILES.map((x, k) => (
          <Appear key={x.label} on={stage >= 1 || reduced} reduced={reduced} style={[styles.tile, { backgroundColor: x.bg }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name={x.icon} size={12} color={x.color} />
              <T w="semibold" size={10.5} color={x.color} numberOfLines={1} style={{ flexShrink: 1 }}>{t(x.label)}</T>
            </View>
            <Count to={x.value} run={run && stage >= 1 + (k > 1 ? 1 : 0)} reduced={reduced} size={24} color={colors.ink} />
            {x.before ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Ionicons name="arrow-down" size={10} color={colors.good} />
                <T w="semibold" size={10} color={colors.good}>{t('from {n} last week', { n: x.before })}</T>
              </View>
            ) : null}
          </Appear>
        ))}
      </View>

      {/* Speaking per day, Monday to Sunday. */}
      <View style={styles.days}>
        {DAYS.map((h, k) => (
          <View key={k} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
            <View style={{ height: 38, justifyContent: 'flex-end', width: '100%', alignItems: 'center' }}>
              <Animated.View style={[styles.day, { height: 38 * h, transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [38 * h, 0] }) }], opacity: grow }]} />
            </View>
          </View>
        ))}
      </View>

      {/* This week against last week, as a rate, so a longer week is not counted as worse. */}
      <View style={{ alignSelf: 'stretch', marginTop: 10 }}>
        <T w="semibold" size={11} color={colors.inkSoft}>{t('Filler words per 100 words')}</T>
        {[{ l: 'Last week', v: 4.1, c: colors.inkFaint }, { l: 'This week', v: 3.2, c: colors.filler }].map((r) => (
          <View key={r.l} style={styles.cmpRow}>
            <T size={10.5} color={colors.inkSoft} style={{ width: 70 }} numberOfLines={1}>{t(r.l)}</T>
            <View style={styles.cmpTrack}>
              <Animated.View style={[styles.cmpFill, { backgroundColor: r.c, width: `${(r.v / 4.5) * 100}%`, opacity: cmp, transform: [{ scaleX: cmp }] }]} />
            </View>
            <T w="bold" size={11} style={{ width: 26, textAlign: 'right' }}>{r.v.toFixed(1)}</T>
          </View>
        ))}
      </View>
      <Appear on={stage >= 4 || reduced} reduced={reduced} style={styles.fillerRow}>
        {FILLERS.map((f) => (
          <View key={f.w} style={styles.fillerChip}>
            <T w="semibold" size={11}>{f.w}</T>
            <T size={10} color={colors.inkSoft}>{`×${f.n}`}</T>
          </View>
        ))}
      </Appear>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Page 3: a mistake turned into a lesson                              */
/* ------------------------------------------------------------------ */

const LOOP: { label: string; icon: keyof typeof Ionicons.glyphMap; color: string }[] = [
  { label: 'Original speech', icon: 'play', color: colors.inkSoft },
  { label: 'Mistake identified', icon: 'alert', color: colors.grammar },
  { label: 'Explanation', icon: 'bulb', color: colors.gold },
  { label: 'Better expression', icon: 'sparkles', color: colors.accent },
  { label: 'Retry', icon: 'mic', color: colors.brand },
  { label: 'Improvement', icon: 'trending-up', color: colors.good },
];

/** Steps of the second example, after the grammar one: a word in a meeting, and a stronger one for next time. */
const WORD_STEPS = 5;

function LessonsArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const step = useCycle(LOOP.length + 1 + WORD_STEPS, 1500, run, reduced);
  const word = step - LOOP.length - 1;
  // With motion reduced both examples are shown, one under the other.
  if (reduced) return <View style={{ alignSelf: 'stretch', gap: 10 }}><GrammarLesson step={LOOP.length} run={false} reduced /><WordLesson at={WORD_STEPS - 1} reduced /></View>;
  return word >= 0 ? <WordLesson at={word} reduced={false} /> : <GrammarLesson step={step} run={run} reduced={false} />;
}

/** In a meeting someone says "beautiful"; Lango offers "magnificent" for next time. */
function WordLesson({ at, reduced }: { at: number; reduced: boolean }) {
  const { t } = useT();
  const marked = at >= 1;
  return (
    <View style={[styles.art, { backgroundColor: colors.card, justifyContent: 'center', gap: 12 }]}>
      <ExampleTag />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 }}>
        <Ionicons name="videocam" size={16} color={colors.accent} />
        <T w="bold" size={13} color={colors.accent}>{t('In a meeting')}</T>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
        {[colors.brand, '#1E88E5', '#22B55E', '#F5A623'].map((c, k) => (
          <View key={c} style={[styles.avatar, { backgroundColor: c, borderWidth: 3, borderColor: k === 0 ? colors.brandSoft : 'transparent' }]}><Ionicons name="person" size={16} color={colors.white} /></View>
        ))}
      </View>
      <View style={[styles.sentence, { alignSelf: 'stretch' }]}>
        <T size={16} content>
          The design looks{' '}
          <T size={16} w={marked ? 'bold' : 'regular'} color={marked ? colors.vocab : colors.ink} style={marked ? { backgroundColor: colors.vocabSoft } : null}>beautiful</T>.
        </T>
      </View>
      <Appear on={at >= 2} reduced={reduced} style={[styles.why, { alignSelf: 'stretch', backgroundColor: colors.vocabSoft }]}>
        <Ionicons name="sparkles" size={15} color={colors.vocab} />
        <T size={12.5} color={colors.ink} style={{ flex: 1 }}>{t('Next time, say “magnificent”. It sounds more professional in a meeting.')}</T>
      </Appear>
      <Appear on={at >= 3} reduced={reduced} style={[styles.sentence, styles.better, { alignSelf: 'stretch' }]}>
        <T w="semibold" size={16} color="#137A45" content>The design looks magnificent.</T>
      </Appear>
    </View>
  );
}

function GrammarLesson({ step, run, reduced }: { step: number; run: boolean; reduced: boolean }) {
  const { t } = useT();
  const at = Math.min(step, LOOP.length - 1);
  const wave = useLoop(run && !reduced && (at === 0 || at === 4), 900);
  const pulse = useLoop(run && !reduced && at === 4, 1100);
  return (
    <View style={[styles.art, { backgroundColor: colors.card, flexDirection: 'row', alignItems: 'stretch', gap: 14 }]}>
      <ExampleTag />
      {/* The learning loop, one step lit at a time. */}
      <View style={{ width: 30, alignItems: 'center', paddingVertical: 4 }}>
        <View style={styles.pathLine} />
        <View style={[styles.pathFill, { height: `${(at / (LOOP.length - 1)) * 100}%` }]} />
        <View style={{ flex: 1, justifyContent: 'space-between' }}>
          {LOOP.map((s, k) => (
            <View key={s.label} style={[styles.node, { backgroundColor: k <= at ? s.color : colors.cardMuted }]}>
              <Ionicons name={s.icon} size={13} color={k <= at ? colors.white : colors.inkFaint} />
            </View>
          ))}
        </View>
      </View>
      <View style={{ flex: 1, paddingTop: 18, gap: 8 }}>
        <T w="bold" size={13} color={LOOP[at].color} accessibilityLiveRegion="polite">{t(LOOP[at].label)}</T>
        {/* The learner's own recording of the sentence. */}
        <View style={styles.clip}>
          <View style={styles.playBtn}><Ionicons name="play" size={12} color={colors.white} /></View>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 22 }}>
            {VOICE.concat(VOICE.slice(0, 6)).map((h, k) => (
              <Animated.View key={k} style={[styles.clipBar, { transform: [{ scaleY: reduced || at !== 0 ? h * 0.7 : wave.interpolate({ inputRange: [0, 0.5, 1], outputRange: [h * 0.7, 0.3 + ((k * 5) % 9) / 14, h * 0.7] }) }] }]} />
            ))}
          </View>
        </View>
        <View style={styles.sentence}>
          <T size={14} content>
            I{' '}
            <T size={14} w={at >= 1 ? 'semibold' : 'regular'} color={at >= 1 ? colors.grammar : colors.ink} style={at >= 1 ? styles.wrong : null}>am</T>
            {' '}agree with this idea.
          </T>
        </View>
        <Appear on={at >= 2} reduced={reduced} style={styles.why}>
          <Ionicons name="bulb" size={14} color={colors.gold} />
          <T size={12} color={colors.ink} style={{ flex: 1 }}>{t('"Agree" is already a verb, so it does not need "am".')}</T>
        </Appear>
        <Appear on={at >= 3} reduced={reduced} style={[styles.sentence, styles.better]}>
          <T w="semibold" size={14} color="#137A45" content>I agree with this idea.</T>
        </Appear>
        <Appear on={at >= 4} reduced={reduced} style={styles.retry}>
          <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={[styles.retryHalo, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }]} />
            <View style={styles.retryMic}><Ionicons name={at >= 5 ? 'checkmark' : 'mic'} size={14} color={colors.white} /></View>
          </View>
          <T w="semibold" size={12} style={{ flex: 1 }}>{t(at >= 5 ? 'Second try: correct' : 'Your turn: say it again')}</T>
        </Appear>
        <Appear on={at >= 5} reduced={reduced} style={styles.improve}>
          <T w="semibold" size={11} color="#137A45">{t('Used right 3 times this week')}</T>
          <View style={styles.improveTrack}><View style={styles.improveFill} /></View>
        </Appear>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Page 4: growth over time                                            */
/* ------------------------------------------------------------------ */

const RINGS = [
  { label: 'Speaking time', value: '3h 20m', pct: 0.82, color: '#FF4F7B' },
  { label: 'Sessions', value: '14', pct: 0.7, color: '#FFD84D' },
  { label: 'Practice days', value: '5/7', pct: 0.71, color: '#3DDC97' },
];
// Filler words per 100 words over six weeks: falling.
const TREND = [5.2, 4.9, 4.4, 4.1, 3.6, 3.1];
const MILESTONES: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'First week complete', icon: 'flag' },
  { label: '12 mistakes practiced', icon: 'checkmark-done' },
  { label: 'Steadier pace', icon: 'speedometer' },
];

/** The three rings fill on their own clock, so the rest of the picture does not redraw with them. */
function Rings({ run, reduced }: { run: boolean; reduced: boolean }) {
  const steps = 12;
  const n = useStage(steps, 80, run, reduced);
  const size = 112;
  return (
    <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
      {RINGS.map((r, k) => {
        const rad = 50 - k * 13;
        const c = 2 * Math.PI * rad;
        const p = r.pct * (n / steps);
        return (
          <G key={r.label}>
            <Circle cx={56} cy={56} r={rad} stroke="rgba(255,255,255,0.1)" strokeWidth={10} fill="none" />
            <Circle cx={56} cy={56} r={rad} stroke={r.color} strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - p)} />
          </G>
        );
      })}
    </Svg>
  );
}

function GrowthArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const { t } = useT();
  const stage = useStage(4, 700, run, reduced);
  const draw = useOnce(run && stage >= 1, reduced, 1300);
  const [chartW, setChartW] = useState(0);
  const H = 54;
  const max = 5.6;
  const min = 2.6;
  const pts = TREND.map((v, k) => [(k / (TREND.length - 1)) * chartW, H - ((v - min) / (max - min)) * H] as const);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <LinearGradient colors={['#0E2A22', '#123B2F']} style={[styles.art, styles.artDark]}>
      <ExampleTag dark />
      <View style={{ alignSelf: 'flex-start' }}>
        <T w="bold" size={15} color={colors.white}>{t('Your progress')}</T>
        <T size={11} color="rgba(255,255,255,0.65)">{t('This week')}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, alignSelf: 'stretch', marginTop: 8 }}>
        <Rings run={run} reduced={reduced} />
        <View style={{ flex: 1, gap: 6 }}>
          {RINGS.map((r) => (
            <View key={r.label}>
              <T size={10.5} color="rgba(255,255,255,0.7)">{t(r.label)}</T>
              <T w="bold" size={16} color={r.color}>{r.value}</T>
            </View>
          ))}
        </View>
      </View>

      {/* The trend line draws itself from left to right. */}
      <View style={styles.trend}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T w="semibold" size={11} color="rgba(255,255,255,0.85)">{t('Filler words per 100 words')}</T>
          <View style={styles.delta}><Ionicons name="arrow-down" size={10} color="#0E2A22" /><T w="bold" size={10.5} color="#0E2A22">40%</T></View>
        </View>
        <View style={{ height: H + 8, marginTop: 6, overflow: 'hidden' }} onLayout={(e: LayoutChangeEvent) => setChartW(e.nativeEvent.layout.width)}>
          {chartW ? (
            <Svg width={chartW} height={H + 8}>
              <Path d={d} stroke="#3DDC97" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" transform="translate(0 4)" />
              {pts.map((p, k) => <Circle key={k} cx={p[0]} cy={p[1] + 4} r={k === pts.length - 1 ? 4.5 : 2.5} fill={k === pts.length - 1 ? '#FFFFFF' : '#3DDC97'} />)}
            </Svg>
          ) : null}
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#123A2E', transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [0, chartW || 300] }) }] }]} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, justifyContent: 'center' }}>
        {MILESTONES.map((m, k) => (
          <Appear key={m.label} on={stage >= 2 + (k ? 1 : 0)} reduced={reduced} style={styles.badge}>
            <Ionicons name={m.icon} size={12} color="#FFD36E" />
            <T w="semibold" size={11} color={colors.white}>{t(m.label)}</T>
          </Appear>
        ))}
      </View>
    </LinearGradient>
  );
}

/* ------------------------------------------------------------------ */
/* The pages                                                           */
/* ------------------------------------------------------------------ */

/** The fifth page: the slogan, on the brand colour. */
const SLOGAN_PAGE = { key: 'slogan', bg: [colors.brand, colors.brand] as [string, string], accent: colors.white } as const;

export function HowItWorks({ onFinish, onSkip, finishLabel = "Let's Start" }: { onFinish: () => void; onSkip?: () => void; finishLabel?: string }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [boxW, setBoxW] = useState(0);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [shown] = useState(() => new Animated.Value(1));
  // The slogan page comes after the four pages.
  const total = INTRO_PAGES.length + 1;
  const slogan = i === INTRO_PAGES.length;
  const page = slogan ? SLOGAN_PAGE : INTRO_PAGES[i];
  // The width of the screen the intro is in. On a laptop that is the phone frame, not the window.
  const wide = boxW >= 760;
  const narrow = boxW > 0 && boxW < 360;

  useEffect(() => {
    if (reduced) { shown.setValue(1); return; }
    shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [i, reduced, shown]);

  const go = (n: number) => {
    tap();
    setDir(n > i ? 1 : -1);
    setI(n);
  };
  const next = () => go(i + 1);
  const Art = page.key === 'coach' ? CoachArt : page.key === 'report' ? ReportArt : page.key === 'lessons' ? LessonsArt : GrowthArt;
  const artIn = { opacity: shown, transform: [{ translateX: shown.interpolate({ inputRange: [0, 1], outputRange: [40 * dir, 0] }) }, { scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] };
  const textIn = { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] };
  const titleSize = wide ? 40 : narrow ? 25 : 28;

  return (
    <LinearGradient colors={page.bg} style={{ flex: 1 }} onLayout={(e: LayoutChangeEvent) => setBoxW(e.nativeEvent.layout.width)}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={t('Step {n} of {total}', { n: i + 1, total })}>
          {[...INTRO_PAGES, SLOGAN_PAGE].map((p, k) => (
            <View key={p.key} style={[styles.stepBar, { backgroundColor: k <= i ? page.accent : slogan ? 'rgba(255,255,255,0.35)' : 'rgba(28,32,51,0.12)' }]} />
          ))}
        </View>
        <T w="bold" size={13} color={slogan ? colors.white : colors.ink} style={{ fontVariant: ['tabular-nums'], minWidth: 38, textAlign: 'center' }}>{`${i + 1} / ${total}`}</T>
        {onSkip ? (
          <Pressable onPress={() => { tap(); onSkip(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
            <T w="semibold" size={14} color={slogan ? colors.white : colors.inkSoft}>{t('Skip')}</T>
          </Pressable>
        ) : null}
      </View>
      {boxW && slogan ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} bounces={false} showsVerticalScrollIndicator={false}>
          <IntroSlogan />
        </ScrollView>
      ) : boxW && page.key !== 'slogan' ? (
        <ScrollView contentContainerStyle={[styles.body, wide && styles.bodyWide, { paddingBottom: 12 }]} bounces={false} showsVerticalScrollIndicator={false}>
          <Animated.View style={[wide ? { flex: 1, maxWidth: 440 } : { alignSelf: 'stretch' }, artIn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Art key={page.key} run reduced={reduced} />
          </Animated.View>
          <Animated.View style={[wide ? { flex: 1, maxWidth: 440 } : { marginTop: 22, alignSelf: 'stretch' }, textIn]}>
            <View style={[styles.label, { backgroundColor: page.accent }]}>
              <Ionicons name={page.icon} size={13} color={colors.white} />
              <T w="semibold" size={12} color={colors.white}>{t(page.label)}</T>
            </View>
            <T w="extrabold" size={titleSize} style={{ lineHeight: Math.round(titleSize * 1.2), marginTop: 10 }} accessibilityRole="header">{t(page.title)}</T>
            <T size={15} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 22 }}>{t(page.body)}</T>
            <View style={[styles.message, { borderColor: page.accent }]}>
              <T w="semibold" size={14} color={colors.ink} style={{ lineHeight: 20 }}>{t(page.message)}</T>
            </View>
            {page.key === 'coach' ? (
              <View style={styles.privacy}>
                <Ionicons name="hand-left" size={13} color={colors.inkSoft} />
                <T size={12} color={colors.inkSoft} style={{ flex: 1 }}>{t('Recording starts only when you tap and stays visible until you stop. Ask the people you talk with before you record them.')}</T>
              </View>
            ) : page.key === 'growth' ? (
              <View style={styles.privacy}>
                <Ionicons name="shield-checkmark" size={13} color={colors.inkSoft} />
                <T size={12} color={colors.inkSoft} style={{ flex: 1 }}>{t('Your progress is built only from your real sessions. No made-up scores.')}</T>
              </View>
            ) : null}
          </Animated.View>
        </ScrollView>
      ) : <View style={{ flex: 1 }} />}
      {/* Next and Back stay on screen on every page, however long the page is. */}
      <View style={[styles.nav, { paddingBottom: insets.bottom + 14 }]}>
        {i > 0 ? (
          <Pressable onPress={() => go(i - 1)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
            <Ionicons name={dirIcon('chevron-back')} size={16} color={colors.ink} />
            <T w="semibold" size={15} color={colors.ink}>{t('Back')}</T>
          </Pressable>
        ) : null}
        {slogan ? (
          <Pressable onPress={() => { tap('medium'); onFinish(); }} accessibilityRole="button" style={({ pressed }) => [styles.finish, { opacity: pressed ? 0.9 : 1 }]}>
            <T w="bold" size={16} color={colors.brand}>{t(finishLabel)}</T>
            <Ionicons name={dirIcon('arrow-forward')} size={18} color={colors.brand} />
          </Pressable>
        ) : <Button label={t('Next')} icon={dirIcon('arrow-forward')} onPress={next} style={{ flex: 1, backgroundColor: page.accent }} />}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 8, width: '100%', maxWidth: 1000, alignSelf: 'center' },
  steps: { flex: 1, flexDirection: 'row', gap: 6 },
  stepBar: { flex: 1, height: 5, borderRadius: 3 },
  finish: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.pill, backgroundColor: colors.white },
  skip: { minWidth: 44, alignItems: 'flex-end', paddingVertical: 6 },
  body: { padding: 20, paddingTop: 10, width: '100%', maxWidth: 520, alignSelf: 'center' },
  bodyWide: { maxWidth: 1000, flexDirection: 'row', alignItems: 'center', gap: 56, flexGrow: 1 },
  art: { borderRadius: radius.xl, padding: 16, alignItems: 'center', minHeight: 320, overflow: 'hidden', ...shadowLg },
  artDark: { paddingTop: 16 },
  artSteps: { position: 'absolute', top: 9, left: 12, flexDirection: 'row', gap: 5, zIndex: 2 },
  artStep: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  example: { position: 'absolute', top: 12, right: 12, backgroundColor: colors.cardMuted, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, zIndex: 2 },

  recBar: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7, marginTop: 24 },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#FF4D5A' },
  recHalo: { position: 'absolute', width: 9, height: 9, borderRadius: 5, backgroundColor: '#FF4D5A' },
  stopPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E5383B', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  people: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 10 },
  person: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1.5, borderColor: 'transparent' },
  avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  voice: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 16 },
  voiceBar: { width: 3, height: 16, borderRadius: 2, backgroundColor: colors.brand },
  line: { borderRadius: 14, paddingHorizontal: 11, paddingVertical: 7, maxWidth: '92%' },
  lineYou: { alignSelf: 'flex-start', backgroundColor: 'rgba(236,45,94,0.22)', borderBottomLeftRadius: 4 },
  lineTeam: { alignSelf: 'flex-end', backgroundColor: 'rgba(255,255,255,0.1)', borderBottomRightRadius: 4 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, justifyContent: 'center' },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill },
  kindDot: { width: 6, height: 6, borderRadius: 3 },

  reportHead: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  reportIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tiles: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  tile: { width: '48%', flexGrow: 1, borderRadius: radius.md, padding: 10, gap: 1 },
  days: { alignSelf: 'stretch', flexDirection: 'row', gap: 6, marginTop: 12, paddingHorizontal: 4 },
  day: { width: '56%', borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: colors.filler },
  cmpRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  cmpTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.cardMuted, overflow: 'hidden' },
  cmpFill: { height: 8, borderRadius: 4, transformOrigin: 'left' },
  fillerRow: { flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' },
  fillerChip: { flexDirection: 'row', alignItems: 'baseline', gap: 4, backgroundColor: colors.fillerSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },

  pathLine: { position: 'absolute', top: 14, bottom: 14, width: 3, borderRadius: 2, backgroundColor: colors.cardMuted },
  pathFill: { position: 'absolute', top: 14, width: 3, borderRadius: 2, backgroundColor: colors.accent, maxHeight: '90%' },
  node: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.card },
  clip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.cardMuted, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 5 },
  playBtn: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  clipBar: { flex: 1, height: 20, borderRadius: 2, backgroundColor: colors.inkFaint },
  sentence: { backgroundColor: colors.cardMuted, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 9 },
  better: { backgroundColor: colors.goodSoft },
  wrong: { textDecorationLine: 'line-through', backgroundColor: colors.grammarSoft },
  why: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: radius.md, backgroundColor: colors.goldSoft },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  retryHalo: { position: 'absolute', width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brand },
  retryMic: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  improve: { gap: 5 },
  improveTrack: { height: 7, borderRadius: 4, backgroundColor: colors.goodSoft, overflow: 'hidden' },
  improveFill: { width: '75%', height: 7, borderRadius: 4, backgroundColor: colors.good },

  trend: { alignSelf: 'stretch', marginTop: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: radius.md, padding: 10 },
  delta: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#3DDC97', borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },

  label: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  message: { marginTop: 14, borderLeftWidth: 3, paddingLeft: 12, paddingVertical: 2 },
  privacy: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, backgroundColor: 'rgba(255,255,255,0.65)', borderRadius: radius.md, padding: 10 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 10, width: '100%', maxWidth: 520, alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 14, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.75)' },
});
