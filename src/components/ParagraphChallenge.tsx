// The full paragraph read back. While the learner speaks, the paragraph follows their voice:
// the word they are on is highlighted, and each red mistake turns green the moment the fix is said.
// Where live recognition is not available, the take is checked when it ends, and the screen says so.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Linking, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Card, T, fmtTime, tap } from './ui';
import { FriendlyError, transcribe } from '@/lib/api';
import { keepRecording } from '@/lib/audioStore';
import { ensureAiConsent } from '@/lib/consent';
import { liveSupport, startLive, type LiveTake } from '@/lib/liveSpeech';
import { useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import { useTake } from '@/lib/useTake';
import { useMicHold } from '@/lib/liveCoach';
import { buildPlan, initialLive, trackLive, type LiveState, type Plan } from '@/lib/words';
import { mostlyArabic, tr } from '@/lib/i18n';
import { stopSpeaking } from '@/lib/voice';
import { stopClip } from '@/lib/clips';
import type { Mastery, Session } from '@/lib/types';

/** Share of the paragraph that must be read for the take to count as the whole paragraph. */
const READ_ENOUGH = 0.85;
/** Dark enough to read as small text on white and on the soft green. */
const GOOD_TEXT = '#146C3A';
const MAX_SEC = 300;
const now = () => Date.now();

export type ChallengeResult = { allGreen: boolean; green: boolean[]; transcript: string; audio: string | null; live: boolean; readShare: number };

export function ParagraphChallenge({ session, mastery, onDone, onGreen }: { session: Session; mastery: Mastery; onDone: (r: ChallengeResult) => void; onGreen?: () => void }) {
  const { profile, patchProfile } = useStore();
  const plan = useMemo<Plan>(() => buildPlan(mastery.original, mastery.items.map((i) => ({ quote: i.quote, fix: i.fix }))), [mastery.original, mastery.items]);
  const support = useMemo(() => liveSupport(), []);
  const [state, setState] = useState<LiveState>(() => initialLive(plan));
  const [phase, setPhase] = useState<'idle' | 'live' | 'checking'>('idle');
  const [error, setError] = useState('');
  const [needsPermission, setNeedsPermission] = useState(false);
  const [peek, setPeek] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const liveTake = useRef<LiveTake | null>(null);
  const stateRef = useRef(state);
  const textRef = useRef('');
  const paint = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (paint.current) clearTimeout(paint.current); }, []);
  const startedAt = useRef(0);
  const take = useTake(MAX_SEC, () => ensureAiConsent(profile, patchProfile));
  const arabic = mostlyArabic(mastery.original);
  const target = mastery.target;
  const scroller = useRef<ScrollViewInstance>(null);
  // Where each word sits, so the paragraph scrolls along with the reader.
  // Where each word sits, measured on layout, so the view can follow the reader.
  const [rows] = useState(() => new Map<number, number>());
  const setRow = useCallback((i: number, y: number) => { rows.set(i, y); }, [rows]);
  useEffect(() => {
    const y = rows.get(state.cursor);
    if (y != null && (phase === 'live' || take.recording)) scroller.current?.scrollTo({ y: Math.max(0, y - 90), animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.cursor]);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => {
    if (phase !== 'live') return;
    const t = setInterval(() => setElapsed(Math.floor((now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [phase]);
  useMicHold(phase === 'live'); // live following has its own mic: the Live Coach stands aside for it too
  // Leaving the screen ends the take without saving it.
  useEffect(() => () => { liveTake.current?.cancel(); }, []);

  const unresolved = plan.items.filter((it, i) => it.from >= 0 && !state.green[i]).length;
  const tracked = plan.items.filter((it) => it.from >= 0).length;
  const progress = plan.words.length ? state.cursor / plan.words.length : 0;
  // What the line under the bar says while the words follow the voice. It comes from the place in the paragraph, so it costs no update of its own.
  const cheer = progress >= 0.85 ? 'Almost at the end!' : progress >= 0.5 ? 'Past the middle. Keep going!' : state.cursor > 0 ? 'Keep reading.' : 'Start reading.';
  const said = useMemo(() => state.heard.filter(Boolean).length, [state.heard]);

  async function startLiveTake() {
    if (!(await ensureAiConsent(profile, patchProfile))) return;
    stopSpeaking();
    stopClip();
    setError('');
    setNeedsPermission(false);
    const fresh = initialLive(plan);
    setState(fresh);
    stateRef.current = fresh;
    textRef.current = '';
    const hints = [...new Set(plan.words.map((w) => w.text.replace(/[.,!?;:]+$/, '')))];
    const t = await startLive(target, session.variety, hints, {
      onText: (text, final) => {
        textRef.current = text;
        const next = trackLive(plan, text, stateRef.current, final);
        // A fix that just turned green is celebrated as it is said.
        if (next.green.some((g, i) => g && !stateRef.current.green[i])) { if (onGreen) onGreen(); else tap('success'); }
        stateRef.current = next;
        // The place is always kept, but the screen is redrawn at most four times a second, and at once when a result is final.
        if (final) { if (paint.current) clearTimeout(paint.current); paint.current = null; setState(next); }
        else if (!paint.current) paint.current = setTimeout(() => { paint.current = null; setState(stateRef.current); }, 250);
      },
      onError: (message, permission) => {
        setError(tr(message));
        if (permission) setNeedsPermission(true);
      },
      onEnd: async (uri) => {
        liveTake.current = null;
        if (!uri && !textRef.current) { setPhase('idle'); return; }
        if (paint.current) { clearTimeout(paint.current); paint.current = null; }
        setPhase('checking');
        let text = textRef.current;
        // The last words may still be partial: count what was heard as final.
        let last = trackLive(plan, text, stateRef.current, true);
        let live = true;
        // The browser's speech service can stop hearing without a word of warning (no service, a dropped
        // connection). When live tracking caught less than half the paragraph, check the recording itself.
        if (uri && last.cursor < plan.words.length / 2) {
          try {
            const res = await transcribe(uri, target, true);
            const again = trackLive(plan, res.text, initialLive(plan), true);
            if (again.cursor > last.cursor) {
              text = res.text;
              last = again;
              live = false;
            }
          } catch (e) {
            if (!text.trim()) setError(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
          }
        }
        setState(last);
        const audio = await keepRecording(uri, `paragraph-${session.id}-${now().toString(36)}`);
        setPhase('idle');
        finish(last, text, audio, live);
      },
    });
    if (!t) return;
    liveTake.current = t;
    startedAt.current = now();
    setElapsed(0);
    setPhase('live');
    tap('medium');
  }

  function stopLiveTake() {
    liveTake.current?.stop();
    setPhase('checking');
  }

  // Without live recognition: record the whole paragraph, then check it with the transcription service.
  async function toggleRecordedTake() {
    if (take.recording) {
      take.stop();
      return;
    }
    setError('');
    setState(initialLive(plan));
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However the take ends (the stop button, the time limit, leaving the app), what was read is checked.
    const t = await ended;
    if (!t?.uri) return;
    setPhase('checking');
    try {
      const res = await transcribe(t.uri, target, true);
      const st = trackLive(plan, res.text, initialLive(plan), true);
      setState(st);
      const audio = await keepRecording(t.uri, `paragraph-${session.id}-${now().toString(36)}`);
      finish(st, res.text, audio, false);
    } catch (e) {
      setError(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
    } finally {
      setPhase('idle');
    }
  }

  function finish(st: LiveState, transcript: string, audio: string | null, live: boolean) {
    const readShare = plan.words.length ? st.cursor / plan.words.length : 0;
    const allGreen = plan.items.every((it, i) => it.from < 0 || st.green[i]);
    onDone({ allGreen: allGreen && readShare >= READ_ENOUGH, green: st.green, transcript, audio, live, readShare });
  }

  const recordingNow = phase === 'live' || take.recording;

  return (
    <View>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={styles.status}>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13}>{tr('{n} of {total} fixes green', { n: tracked - unresolved, total: tracked })}</T>
            <View style={styles.track}><View style={[styles.fill, recordingNow && styles.fillLive, { width: `${Math.round(progress * 100)}%` }]} /></View>
          </View>
          {recordingNow ? (
            <View style={styles.liveTag}>
              <View style={styles.liveDot} />
              <T w="bold" size={12} color={colors.grammar}>{phase === 'live' ? tr('LIVE') : tr('REC')} {fmtTime(phase === 'live' ? elapsed : take.seconds)}</T>
            </View>
          ) : (
            <Pressable onPress={() => setPeek((p) => !p)} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: peek }}>
              <T w="semibold" size={12} color={colors.brand}>{peek ? tr('Hide fixes') : tr('Show fixes')}</T>
            </Pressable>
          )}
        </View>
        {phase === 'live' ? (
          <View style={styles.cheer}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="sparkles" size={15} color={GOOD_TEXT} />
              {/* Only this text is announced: it changes three times in a read, the count on every word. */}
              <T w="semibold" size={13} color={GOOD_TEXT} numberOfLines={1} style={{ flex: 1 }} accessibilityLiveRegion="polite">{tr(cheer)}</T>
            </View>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
              <T w="bold" size={12} color={GOOD_TEXT} numberOfLines={1}>{tr('{n} of {total} words', { n: said, total: plan.words.length })}</T>
            </View>
          </View>
        ) : null}
        <ScrollView ref={scroller} style={{ maxHeight: 360 }} contentContainerStyle={{ padding: 16 }} nestedScrollEnabled>
          {/* The paragraph flows in its own script's direction, whatever the app language is. */}
          <View style={[styles.flow, { direction: arabic ? 'rtl' : 'ltr' }]}>
            {renderWords(plan, state, peek, recordingNow, setRow)}
          </View>
        </ScrollView>
      </Card>

      {!support.live ? (
        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={18} color={colors.inkSoft} />
          <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>
            {support.why === 'update'
              ? tr('Live tracking needs the latest version of the app. You can still read the paragraph: we check it when you finish.')
              : support.why === 'browser'
                ? tr('This browser cannot follow your words live. Try Chrome, Edge or Safari, or read it now and we check it when you finish.')
                : tr('Speech recognition is not available on this device. Read the paragraph and we check it when you finish.')}
          </T>
        </View>
      ) : null}

      <View style={{ alignItems: 'center', marginTop: 18 }}>
        <Pressable
          onPress={() => (support.live ? (phase === 'live' ? stopLiveTake() : startLiveTake()) : toggleRecordedTake())}
          disabled={phase === 'checking' || take.starting || take.stopping}
          accessibilityRole="button"
          accessibilityLabel={recordingNow ? tr('Stop reading') : tr('Start reading')}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: phase === 'checking' ? 0.6 : 1 })}
        >
          <LinearGradient colors={recordingNow || take.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
            {phase === 'checking' || take.starting || take.stopping ? <ActivityIndicator color={colors.white} /> : <Ionicons name={recordingNow ? 'stop' : 'mic'} size={34} color={colors.white} />}
          </LinearGradient>
        </Pressable>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 10, textAlign: 'center' }}>
          {phase === 'checking' ? tr('Checking...') : take.stopping ? tr('Saving…') : take.starting ? tr('Starting…') : recordingNow ? tr('Read to the end, then tap to finish') : tr('Tap the mic and read the whole paragraph, with every fix')}
        </T>
        {needsPermission && Platform.OS !== 'web' ? (
          <Pressable onPress={() => Linking.openSettings()} style={{ marginTop: 6 }} accessibilityRole="button">
            <T w="semibold" size={13} color={colors.brand}>{tr('Open settings')}</T>
          </Pressable>
        ) : null}
        {error || take.error ? <T size={13} color={colors.grammar} style={{ marginTop: 8, textAlign: 'center' }}>{error || take.error}</T> : null}
      </View>
    </View>
  );
}

function renderWords(plan: Plan, st: LiveState, peek: boolean, active: boolean, at: (i: number, y: number) => void) {
  const out: React.ReactNode[] = [];
  for (let i = 0; i < plan.words.length; i++) {
    const w = plan.words[i];
    if (w.item !== null) {
      const it = plan.items[w.item];
      const idx = w.item;
      const from = it.from;
      out.push(<FixWord onY={(y) => at(from, y)} key={`f${i}`} quote={it.quote} fix={it.fix} green={st.green[idx]} pending={st.pending[idx]} peek={peek} current={active && st.cursor >= it.from && st.cursor < it.to} />);
      i = it.to - 1;
      continue;
    }
    const current = active && i === st.cursor;
    out.push(<Word key={i} i={i} text={w.text} look={current ? 'now' : st.heard[i] ? 'said' : i < st.cursor ? 'passed' : 'ahead'} at={at} />);
  }
  return out;
}

const WORD_COLOR = { now: colors.ink, said: GOOD_TEXT, passed: colors.inkSoft, ahead: colors.inkFaint };

/**
 * One plain word. Said: green. Passed over: grey. The word the reader is on: on gold. Still to come: faint.
 * Only colours change, never the width, so the lines stay where they are while the reader's eyes are on them;
 * and only the words whose look changed are drawn again.
 */
const Word = memo(function Word({ i, text, look, at }: { i: number; text: string; look: keyof typeof WORD_COLOR; at: (i: number, y: number) => void }) {
  return (
    <View style={[styles.word, look === 'now' && styles.current]} onLayout={(e) => at(i, e.nativeEvent.layout.y)}>
      <T size={17} color={WORD_COLOR[look]} content style={{ lineHeight: 28 }}>{text}</T>
    </View>
  );
});

/** A mistake in the paragraph: red until the fix is said, then green with a little pop. */
function FixWord({ quote, fix, green, pending, peek, current, onY }: { quote: string; fix: string; green: boolean; pending: boolean; peek: boolean; current: boolean; onY: (y: number) => void }) {
  const [pop] = useState(() => new Animated.Value(green ? 1 : 0));
  const was = useRef(green);
  useEffect(() => {
    if (green && !was.current) {
      pop.setValue(0);
      Animated.timing(pop, { toValue: 1, duration: 520, easing: Easing.out(Easing.back(2.2)), useNativeDriver: Platform.OS !== 'web' }).start();
    }
    if (!green) pop.setValue(0);
    was.current = green;
  }, [green, pop]);
  const scale = pop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.18, 1] });
  return (
    <Animated.View onLayout={(e) => onY(e.nativeEvent.layout.y)} style={[styles.word, styles.fixWord, green ? styles.fixGreen : pending ? styles.fixPending : styles.fixRed, current && !green && styles.current, { transform: [{ scale: green ? scale : 1 }] }]}>
      {green ? <Ionicons name="checkmark-circle" size={15} color={colors.good} /> : null}
      <T w="semibold" size={17} color={green ? colors.good : colors.grammar} content style={{ lineHeight: 28, flexShrink: 1 }}>{green ? fix : quote}</T>
      {!green && peek ? <T size={12} color={colors.good} content>{` ${fix}`}</T> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden', marginTop: 6 },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.brand },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.grammarSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.grammar },
  flow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 4, columnGap: 5 },
  word: { borderRadius: 6, paddingHorizontal: 3, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  current: { backgroundColor: colors.goldSoft, borderBottomColor: colors.gold },
  fillLive: { backgroundColor: colors.good },
  cheer: { gap: 2, minHeight: 54, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.goodSoft },
  // A long phrase wraps inside its chip instead of running past the card.
  fixWord: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 3, paddingHorizontal: 6, borderWidth: 1, maxWidth: '100%' },
  fixRed: { backgroundColor: colors.grammarSoft, borderColor: '#F7C1C2' },
  fixPending: { backgroundColor: colors.goldSoft, borderColor: colors.gold },
  fixGreen: { backgroundColor: colors.goodSoft, borderColor: '#A8E3C0' },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 12 },
  mic: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', ...shadow },
});
