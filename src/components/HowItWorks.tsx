// The three-step introduction to how Lango works: record your voice, understand your mistakes, practice
// and improve. Each page has one idea, one large headline and a small animated illustration. The
// illustrations are clearly marked as examples: they show how the app works, never the learner's data.
// Only the page on screen animates. With reduced motion on, every illustration shows its finished state.
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T, tap } from './ui';
import { colors, radius, shadow, shadowLg } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { dirIcon } from '@/lib/i18n';

const NATIVE = Platform.OS !== 'web';

type Page = {
  key: 'record' | 'discover' | 'practice';
  step: string;
  title: string;
  body: string;
  note: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: [string, string];
  accent: string;
};

export const INTRO_PAGES: Page[] = [
  {
    key: 'record',
    step: 'Record your voice',
    title: 'Your voice is where improvement begins.',
    body: 'Just speak naturally. Record your thoughts, conversations, ideas, or anything you want to express.',
    note: 'Lango listens to how you communicate, not just what you write.',
    icon: 'mic',
    tint: ['#FFF0F4', '#FDE3EB'],
    accent: colors.brand,
  },
  {
    key: 'discover',
    step: 'Understand your mistakes',
    title: 'Understand what you can improve.',
    body: 'Lango analyzes your speech, identifies mistakes, and shows you better ways to express your ideas.',
    note: 'Understand why something is wrong, instead of simply memorizing the correction.',
    icon: 'bulb',
    tint: ['#F1F2FF', '#E4E7FD'],
    accent: colors.violet1,
  },
  {
    key: 'practice',
    step: 'Practice and improve',
    title: 'Make every mistake a step forward.',
    body: 'Practice your corrections, try again, and watch your communication improve with every session.',
    note: 'Your mistakes become personalized practice opportunities.',
    icon: 'trending-up',
    tint: ['#ECF9F2', '#DDF3E7'],
    accent: colors.good,
  },
];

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
function Appear({ on, children, style, reduced }: { on: boolean; children: React.ReactNode; style?: object; reduced: boolean }) {
  const [v] = useState(() => new Animated.Value(on || reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) { v.setValue(on ? 1 : 0); return; }
    Animated.timing(v, { toValue: on ? 1 : 0, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [on, reduced, v]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>{children}</Animated.View>;
}

function ExampleTag() {
  const { t } = useT();
  return (
    <View style={styles.example}>
      <T w="semibold" size={10} color={colors.inkSoft}>{t('EXAMPLE')}</T>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Page 1: microphone, live waveform, words turning into a transcript   */
/* ------------------------------------------------------------------ */

const SPOKEN = 'So today I want to tell you about the project I am working on.'.split(' ');
const BARS = [0.3, 0.55, 0.8, 0.45, 1, 0.7, 0.9, 0.5, 0.75, 0.35, 0.85, 0.6, 0.95, 0.4, 0.65, 0.3, 0.7, 0.5];

function RecordArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const { t } = useT();
  const pulse = useLoop(run && !reduced, 1800);
  const wave = useLoop(run && !reduced, 1100);
  const words = useStage(SPOKEN.length, 260, run, reduced);
  const bars = useMemo(() => BARS.map((k, i) => {
    const p = (i * 0.17) % 1;
    const lo = 0.18;
    // Each bar rises and falls at its own point in the loop, so the wave looks like speech.
    return reduced
      ? k * 0.8
      : wave.interpolate({ inputRange: [0, p * 0.5, 0.5, 0.5 + p * 0.5, 1], outputRange: [lo + k * 0.3, k, lo + k * 0.2, k * 0.9, lo + k * 0.3] });
  }), [wave, reduced]);
  return (
    <View style={styles.art}>
      <ExampleTag />
      <View style={styles.micWrap}>
        {!reduced ? (
          <>
            <Animated.View style={[styles.ring, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }] }]} />
            <Animated.View style={[styles.ring, { opacity: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.35, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1.2, 1.5] }) }] }]} />
          </>
        ) : null}
        <LinearGradient colors={['#F4477A', colors.brand]} style={styles.micBig}>
          <Ionicons name="mic" size={34} color={colors.white} />
        </LinearGradient>
      </View>
      <View style={styles.recPill}>
        <View style={styles.recDot} />
        <T w="semibold" size={12} color={colors.grammar}>{t('Recording')}</T>
        <T w="semibold" size={12} color={colors.inkSoft} style={{ fontVariant: ['tabular-nums'] }}>0:12</T>
      </View>
      <View style={styles.wave}>
        {bars.map((s, i) => (
          <Animated.View key={i} style={[styles.bar, { transform: [{ scaleY: s as any }] }]} />
        ))}
      </View>
      <View style={styles.transcript}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <Ionicons name="document-text-outline" size={14} color={colors.brand} />
          <T w="semibold" size={11} color={colors.brand}>{t('TRANSCRIPT')}</T>
        </View>
        <T size={14} style={{ minHeight: 42 }}>
          {SPOKEN.slice(0, words).join(' ')}
          {words < SPOKEN.length ? <T size={14} color={colors.brand}> |</T> : null}
        </T>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Page 2: an original sentence turning into a better one              */
/* ------------------------------------------------------------------ */

const KINDS: { label: string; color: string; bg: string }[] = [
  { label: 'Grammar', color: colors.grammar, bg: colors.grammarSoft },
  { label: 'Filler words', color: colors.filler, bg: colors.fillerSoft },
  { label: 'Natural phrasing', color: colors.vocab, bg: colors.vocabSoft },
  { label: 'Pronunciation tips', color: colors.pron, bg: colors.pronSoft },
  { label: 'Clarity', color: colors.good, bg: colors.goodSoft },
];

function DiscoverArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const { t } = useT();
  const stage = useStage(3 + KINDS.length, 650, run, reduced);
  return (
    <View style={styles.art}>
      <ExampleTag />
      <View style={styles.sentence}>
        <T w="semibold" size={11} color={colors.inkFaint}>{t('YOU SAID')}</T>
        <T size={17} style={{ marginTop: 2 }}>
          I{' '}
          <T size={17} color={stage >= 1 ? colors.grammar : colors.ink} style={stage >= 1 ? styles.wrong : undefined}>am</T>
          {' '}agree with this idea.
        </T>
      </View>
      <Appear on={stage >= 2} reduced={reduced} style={[styles.sentence, styles.better]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="checkmark-circle" size={14} color={colors.good} />
          <T w="semibold" size={11} color={colors.good}>{t('BETTER')}</T>
        </View>
        <T size={17} style={{ marginTop: 2 }}>
          I <T size={17} w="semibold" color={colors.good}>agree</T> with this idea.
        </T>
      </Appear>
      <Appear on={stage >= 3} reduced={reduced} style={styles.why}>
        <Ionicons name="bulb" size={16} color={colors.violet1} />
        <T size={13} color={colors.ink} style={{ flex: 1 }}>{t('"Agree" is already a verb, so it does not need "am".')}</T>
      </Appear>
      <View style={styles.kinds}>
        {KINDS.map((k, i) => (
          <Appear key={k.label} on={stage >= 4 + i} reduced={reduced}>
            <View style={[styles.kind, { backgroundColor: k.bg }]}>
              <View style={[styles.kindDot, { backgroundColor: k.color }]} />
              <T w="semibold" size={11} color={k.color}>{t(k.label)}</T>
            </View>
          </Appear>
        ))}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Page 3: the loop, and a second attempt that gets it right            */
/* ------------------------------------------------------------------ */

const LOOP: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Mistake', icon: 'alert-circle' },
  { label: 'Explanation', icon: 'bulb' },
  { label: 'Practice', icon: 'mic' },
  { label: 'Improvement', icon: 'trending-up' },
];

function PracticeArt({ run, reduced }: { run: boolean; reduced: boolean }) {
  const { t } = useT();
  const stage = useStage(LOOP.length + 2, 600, run, reduced);
  const [fill] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const done = stage >= LOOP.length + 1;
  useEffect(() => {
    if (reduced) { fill.setValue(1); return; }
    if (!done) { fill.setValue(0); return; }
    // Width cannot run on the native thread, so the bar uses the JS driver everywhere.
    Animated.timing(fill, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [done, reduced, fill]);
  return (
    <View style={styles.art}>
      <ExampleTag />
      <View style={styles.loop}>
        {LOOP.map((s, i) => {
          const on = stage > i;
          return (
            <View key={s.label} style={styles.loopItem}>
              <View style={[styles.loopIcon, on ? { backgroundColor: colors.good } : null]}>
                <Ionicons name={s.icon} size={16} color={on ? colors.white : colors.inkFaint} />
              </View>
              <T w={on ? 'semibold' : 'medium'} size={10} color={on ? colors.ink : colors.inkFaint} numberOfLines={1} style={{ marginTop: 4 }}>{t(s.label)}</T>
            </View>
          );
        })}
      </View>
      <View style={[styles.sentence, { opacity: 0.75 }]}>
        <T w="semibold" size={11} color={colors.inkFaint}>{t('FIRST TRY')}</T>
        <T size={15} style={{ marginTop: 2 }}>I <T size={15} color={colors.grammar} style={styles.wrong}>am</T> agree with this idea.</T>
      </View>
      <Appear on={stage >= 3} reduced={reduced} style={[styles.sentence, styles.better]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="mic" size={13} color={colors.good} />
          <T w="semibold" size={11} color={colors.good}>{t('SECOND TRY')}</T>
          {done ? <Ionicons name="checkmark-circle" size={15} color={colors.good} style={{ marginLeft: 'auto' }} /> : null}
        </View>
        <T size={15} style={{ marginTop: 2 }}>I <T size={15} w="semibold" color={colors.good}>agree</T> with this idea.</T>
      </Appear>
      <View style={styles.progress}>
        <Animated.View style={[styles.progressFill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
      </View>
      <T size={11} color={colors.inkSoft} style={{ marginTop: 4, alignSelf: 'flex-start' }}>{t(done ? 'Fix used correctly' : 'Trying again...')}</T>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* The pager                                                           */
/* ------------------------------------------------------------------ */

export function HowItWorks({ onFinish, onSkip, finishLabel = "Let's Start" }: { onFinish: () => void; onSkip?: () => void; finishLabel?: string }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [shown] = useState(() => new Animated.Value(1));
  const page = INTRO_PAGES[i];
  const last = i === INTRO_PAGES.length - 1;

  useEffect(() => {
    if (reduced) { shown.setValue(1); return; }
    shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [i, reduced, shown]);

  const go = (n: number) => {
    tap();
    setDir(n > i ? 1 : -1);
    setI(n);
  };
  const next = () => (last ? onFinish() : go(i + 1));
  const Art = page.key === 'record' ? RecordArt : page.key === 'discover' ? DiscoverArt : PracticeArt;
  const enter = { opacity: shown, transform: [{ translateX: shown.interpolate({ inputRange: [0, 1], outputRange: [28 * dir, 0] }) }] };

  return (
    <LinearGradient colors={page.tint} style={{ flex: 1 }}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={t('Step {n} of {total}', { n: i + 1, total: INTRO_PAGES.length })}>
          {INTRO_PAGES.map((p, k) => (
            <View key={p.key} style={[styles.stepBar, { backgroundColor: k <= i ? page.accent : 'rgba(28,32,51,0.12)' }]} />
          ))}
        </View>
        <T w="semibold" size={13} color={colors.inkSoft} style={{ fontVariant: ['tabular-nums'], minWidth: 30, textAlign: 'center' }}>{`${i + 1}/${INTRO_PAGES.length}`}</T>
        {onSkip && !last ? (
          <Pressable onPress={() => { tap(); onSkip(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
            <T w="semibold" size={14} color={colors.inkSoft}>{t('Skip')}</T>
          </Pressable>
        ) : <View style={styles.skip} />}
      </View>
      <ScrollView contentContainerStyle={[styles.body, wide && styles.bodyWide, { paddingBottom: insets.bottom + 24 }]} bounces={false} showsVerticalScrollIndicator={false}>
        <Animated.View style={[wide ? { flex: 1, maxWidth: 460 } : null, enter]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Art key={page.key} run reduced={reduced} />
        </Animated.View>
        <Animated.View style={[wide ? { flex: 1, maxWidth: 460 } : { marginTop: 26 }, enter]}>
          <View style={styles.overline}>
            <View style={[styles.overIcon, { backgroundColor: page.accent }]}><Ionicons name={page.icon} size={14} color={colors.white} /></View>
            <T w="semibold" size={13} color={page.accent}>{t('Step {n}', { n: i + 1 })} · {t(page.step)}</T>
          </View>
          <T w="extrabold" size={wide ? 40 : 31} style={{ lineHeight: wide ? 48 : 38, marginTop: 10 }} accessibilityRole="header">{t(page.title)}</T>
          <T size={16} color={colors.inkSoft} style={{ marginTop: 12, lineHeight: 24 }}>{t(page.body)}</T>
          <View style={styles.note}>
            <Ionicons name="sparkles" size={16} color={page.accent} />
            <T w="medium" size={14} style={{ flex: 1 }}>{t(page.note)}</T>
          </View>
          <Button label={t(last ? finishLabel : 'Next')} icon={last ? 'checkmark' : 'arrow-forward'} onPress={next} style={{ marginTop: 24, backgroundColor: page.accent }} />
          {i > 0 ? (
            <Pressable onPress={() => go(i - 1)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
              <Ionicons name={dirIcon('chevron-back')} size={16} color={colors.inkSoft} />
              <T w="semibold" size={14} color={colors.inkSoft}>{t('Back')}</T>
            </Pressable>
          ) : null}
        </Animated.View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 8, width: '100%', maxWidth: 1000, alignSelf: 'center' },
  steps: { flex: 1, flexDirection: 'row', gap: 6 },
  stepBar: { flex: 1, height: 5, borderRadius: 3 },
  skip: { minWidth: 44, alignItems: 'flex-end', paddingVertical: 6 },
  body: { padding: 20, paddingTop: 12, width: '100%', maxWidth: 520, alignSelf: 'center' },
  bodyWide: { maxWidth: 1000, flexDirection: 'row', alignItems: 'center', gap: 56, flexGrow: 1 },
  art: { backgroundColor: colors.card, borderRadius: radius.xl, padding: 18, alignItems: 'center', minHeight: 300, justifyContent: 'center', ...shadowLg },
  example: { position: 'absolute', top: 12, right: 12, backgroundColor: colors.cardMuted, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  micWrap: { width: 120, height: 104, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  ring: { position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: colors.brand },
  micBig: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', ...shadow },
  recPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.grammarSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  recDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.grammar },
  wave: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  bar: { width: 4, height: 44, borderRadius: 2, backgroundColor: colors.brand, opacity: 0.85 },
  transcript: { alignSelf: 'stretch', marginTop: 12, backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 12 },
  sentence: { alignSelf: 'stretch', backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 12, marginTop: 10 },
  better: { backgroundColor: colors.goodSoft },
  wrong: { textDecorationLine: 'line-through', backgroundColor: colors.grammarSoft },
  why: { alignSelf: 'stretch', flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.vocabSoft },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, justifyContent: 'center' },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill },
  kindDot: { width: 6, height: 6, borderRadius: 3 },
  loop: { flexDirection: 'row', alignSelf: 'stretch', justifyContent: 'space-between', marginTop: 14, marginBottom: 4 },
  loopItem: { flex: 1, alignItems: 'center' },
  loopIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.cardMuted, alignItems: 'center', justifyContent: 'center' },
  progress: { alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: colors.cardMuted, marginTop: 14, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: colors.good },
  overline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  overIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 18, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: radius.md, padding: 14 },
  back: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 14, paddingVertical: 6 },
});
