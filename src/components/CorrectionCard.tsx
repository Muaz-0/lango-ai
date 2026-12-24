// One grammar correction of a paragraph, as a practice card (the pattern of MistakeCard): the front is what the
// learner said, with the exact moment in their own recording; a tap flips it to the right version (AI voice,
// labelled) ; the learner says it, sees what was heard word by word, and hears before and after.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, T, fmtTime, tap } from './ui';
import { AudioButton } from './AudioButton';
import { ListenButton } from './Voice';
import { BAD_TEXT, GOOD_TEXT, Heard, Marked } from './MistakeCard';
import { HelpIcons, SentenceHelp, type HelpKind } from './SentenceHelp';
import { FriendlyError, transcribe } from '@/lib/api';
import { keepRecording, dropRecording } from '@/lib/audioStore';
import { ensureAiConsent } from '@/lib/consent';
import { fixesOf, newMastery } from '@/lib/mastery';
import { stopSpeaking } from '@/lib/voice';
import { playClip, stopClip, useClip } from '@/lib/clips';
import { diffRange } from '@/lib/skillText';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { keyOf } from '@/lib/skills';
import { useStore } from '@/lib/store';
import { asTarget } from '@/lib/target';
import { colors, motion, radius, shadow } from '@/lib/theme';
import { grow } from '@/lib/recorderMeter';
import { useTake } from '@/lib/useTake';
import { checkFix, heardMarks, listenSpan, type HeardWord } from '@/lib/words';
import { getNative, tr } from '@/lib/i18n';
import type { Session } from '@/lib/types';

const MAX_SEC = 20;
/** A unique file name part for each attempt. */
const clock = () => Date.now();
const stamp = () => clock().toString(36);
const NATIVE = Platform.OS !== 'web';

type Try = { id: string; passed: boolean; repeated: boolean; audio: string | null; words: HeardWord[]; right: number; total: number };

export function CorrectionCard({ session, index, onPass, micLocked, onMic }: {
  session: Session;
  index: number;
  onPass?: () => void;
  /** Another mic on this screen is on, so this one waits. */
  micLocked?: boolean;
  /** Tells the screen when this card's mic turns on and off. */
  onMic?: (on: boolean) => void;
}) {
  const { mastery, saveMastery, profile, patchProfile, recordSkill } = useStore();
  const record = mastery.find((m) => m.sessionId === session.id);
  const base = record?.items[index] ?? newMastery(session).items[index];
  const target = asTarget(session.target);
  const take = useTake(MAX_SEC, () => ensureAiConsent(profile, patchProfile));
  const [checking, setChecking] = useState(false);
  const [side, setSide] = useState<'said' | 'fix'>('said');
  // The tries of this visit, oldest first. Only the newest try and the right one still have a recording.
  const [tries, setTries] = useState<Try[]>([]);
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(1));
  const clipNow = useClip();
  // "Hear the difference": `armed` while the first recording is asked for, `chain` once it really plays.
  const armed = useRef(false);
  const chain = useRef(false);
  const alive = useRef(true);
  const flipping = useRef(false);
  // Leaving the card (the next card, another screen) ends whatever it was playing, the AI voice included.
  useEffect(() => { alive.current = true; return () => { alive.current = false; stopClip(); stopSpeaking(); }; }, []);
  const [help, setHelp] = useState<HelpKind | null>(null);
  // Help asked for on a sample (which is never saved) is kept for as long as the card is open.
  const [extra, setExtra] = useState<{ why?: typeof base.why; tr?: typeof base.tr }>({});
  const cardKey = `${session.id}-${index}`;
  const micOnNow = take.recording || take.starting || take.stopping;
  // The screen is told for as long as the mic is on or what was said is still being checked.
  const busyNow = micOnNow || checking;
  useEffect(() => { onMic?.(busyNow); }, [busyNow, onMic]);
  useEffect(() => () => onMic?.(false), [onMic]);
  const afterAudio = base?.audioVerified ? base.audio : null;
  useEffect(() => {
    const id = `before-${cardKey}`;
    if (!armed.current && !chain.current) return;
    if (clipNow.playing === id || clipNow.loading === id) { chain.current = true; return; }
    // Anything else that stopped the first recording (another button, the mic, a missing file) calls the second half off.
    if (!chain.current) return;
    armed.current = false;
    chain.current = false;
    if (clipNow.finished === id && afterAudio) playClip(`after-${cardKey}`, afterAudio);
  }, [clipNow, cardKey, afterAudio]);
  if (!base) return null;
  const item = { ...base, ...extra };
  // The coach's own record of this fix: its kind, so the same habit is recognised in later sessions.
  const g = fixesOf(session)[index];
  const key = `${session.id}-${index}`;
  // A sample is someone else's example, never the learner's own recording.
  const sample = session.source === 'sample';
  const noAudioNote = sample
    ? tr('This is a sample, so there is no recording of it.')
    : session.source === 'text'
    ? tr('You typed this one, so there is no recording of it.')
    : !session.audio
      ? tr('This session was recorded before Lango kept recordings.')
      : tr('We could not find this moment in your recording.');

  // Where they said it the old way, to the word when the word times are known.
  const mine = session.audio && !sample ? (session.words ? listenSpan(session.words, item.quote) ?? item.span : item.span) : null;

  const update = (fn: (it: typeof item) => typeof item) =>
    saveMastery(session.id, (m) => {
      const cur = m ?? newMastery(session);
      const items = cur.items.map((it, i) => (i === index ? fn(it) : it));
      return { ...cur, items };
    });

  async function toggleRecord() {
    if (checking) return;
    if (take.recording) {
      take.stop();
      return;
    }
    if (micLocked || flipping.current) return;
    stopClip();
    armed.current = false;
    chain.current = false;
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However the take ends (the stop button, the time limit, leaving the app), what was said is checked.
    const t = await ended;
    if (t) check(t.uri);
  }

  async function check(uri: string) {
    setChecking(true);
    let ref: string | null = null;
    let saved = false;
    try {
      // Keep this attempt so the learner can hear it, whether it passed or not.
      ref = await keepRecording(uri, `fix-${session.id}-${index}-${stamp()}`);
      const res = await transcribe(uri, target, true);
      const heard = res.text.trim();
      if (!heard) {
        take.setError(tr('We could not hear enough speech. Try again a little closer to the mic.'));
        return;
      }
      saved = true;
      const c = checkFix(item.quote, item.fix, heard);
      const id = stamp();
      // An older try's file is replaced below, so only this try (and an earlier right one that stays) can still be played.
      if (alive.current) setTries((list) => [...list.map((t) => (t.passed && !c.passed ? t : { ...t, audio: null })), { id, passed: c.passed, repeated: c.repeatedMistake, audio: ref, ...heardMarks(item.fix, heard) }]);
      update((it) => {
        // The newest successful recording replaces the older one; a failed try never does.
        if (it.lastTry && it.lastTry !== it.audio) dropRecording(it.lastTry);
        if (c.passed && it.audio && it.audio !== ref) dropRecording(it.audio);
        return {
          ...it,
          attempts: it.attempts + 1,
          misses: c.passed ? 0 : it.misses + 1,
          verified: it.verified || c.passed,
          verifiedAt: c.passed && !it.verified ? Date.now() : it.verifiedAt,
          audio: c.passed ? ref : it.audio,
          audioVerified: c.passed ? !!ref : it.audioVerified,
          lastTry: ref,
          lastHeard: heard,
          lastPassed: c.passed,
        };
      });
      // Saying the fix right counts for its learning target too (as a repeated sentence, not a new one).
      const skill = keyOf(target, { quote: item.quote, fix: item.fix, category: g?.category, rule: g?.rule });
      if (skill) recordSkill(skill.id, { id: `fix-${session.id}-${index}-${stamp()}`, at: clock(), via: 'repeat', ok: c.passed, answer: heard, audio: c.passed ? ref : null, card: { quote: item.quote, fix: item.fix } });
      if (!alive.current) return;
      if (c.passed) { if (onPass) onPass(); else tap('success'); } else tap('light');
    } catch (e) {
      take.setError(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
    } finally {
      // A take that could not be checked is not kept on the phone.
      if (!saved && ref) dropRecording(ref);
      if (alive.current) setChecking(false);
    }
  }

  const range = diffRange(item.quote, item.fix);
  const beforeId = `before-${key}`;
  const last = tries[tries.length - 1];
  const passed = !!last?.passed;
  const micOn = take.recording || take.starting || take.stopping;
  const micBusy = checking || take.starting || take.stopping;
  // While the mic is on nothing else may play: the mic would hear it, and an AI voice must never pass as the learner's.
  const hush = micOn ? styles.hush : null;

  function flip(to: 'said' | 'fix') {
    // Never while the mic is on, starting or saving: the mic and its stop button live on the back of the card.
    if (micOn || checking || flipping.current) return;
    stopClip();
    armed.current = false;
    chain.current = false;
    if (reduced) { setSide(to); return; }
    // The mic cannot be started in the middle of the turn: it would be on with the front of the card showing.
    flipping.current = true;
    Animated.timing(turn, { toValue: 0, duration: motion.fast, useNativeDriver: NATIVE }).start(() => {
      setSide(to);
      Animated.timing(turn, { toValue: 1, duration: motion.base, useNativeDriver: NATIVE }).start(() => { flipping.current = false; });
    });
  }

  /** Before and after, one after the other: the moment in the first recording, then the learner's own right version. */
  function difference() {
    if (!mine || !session.audio || !item.audioVerified || !item.audio) return;
    chain.current = false;
    armed.current = true;
    playClip(beforeId, session.audio, mine.start, mine.end, { restart: true }).then((ok) => { if (!ok) armed.current = false; });
  }

  return (
    <Animated.View style={{ transform: [{ scaleX: turn }] }}>
    <Card style={[styles.card, { borderColor: item.verified ? colors.good : colors.line }]}>
      <View style={styles.top}>
        <View style={[styles.tag, { backgroundColor: side === 'said' ? colors.grammarSoft : passed || !last ? colors.goodSoft : colors.fillerSoft }]}>
          {passed ? <Ionicons name="checkmark-circle" size={14} color={GOOD_TEXT} /> : null}
          <T w="bold" size={12} color={side === 'said' ? BAD_TEXT : passed || !last ? GOOD_TEXT : colors.ink}>
            {side === 'said' ? tr('YOU SAID') : passed ? tr('You fixed it') : last ? tr('ALMOST THERE') : tr('SAY IT LIKE THIS')}
          </T>
        </View>
        <View style={{ flex: 1 }} />
        {item.verified && !passed ? <Ionicons name="checkmark-circle" size={20} color={colors.good} accessibilityLabel={tr('Fixed')} /> : null}
        <HelpIcons open={help} onToggle={(k) => setHelp((h) => (h === k ? null : k))} canTranslate={getNative() !== target} />
      </View>
      <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{item.issue || tr('Grammar')}{item.span ? ` · ${fmtTime(item.span.start)}` : ''}</T>

      {side === 'said' ? (
        <>
          <View style={{ marginTop: 8 }}><Marked text={item.quote} range={range?.before ?? null} tone="bad" size={22} /></View>
          {/* The learner's own voice, saying it the old way. Loaded only when pressed. */}
          {mine ? <AudioButton id={beforeId} audio={session.audio} start={mine.start} end={mine.end} label={tr('Hear yourself say it')} tone="bad" style={{ marginTop: 12 }} /> : null}
          {!sample && !mine ? <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{noAudioNote}</T> : null}
        </>
      ) : (
        <>
          <View style={{ marginTop: 8 }}><Marked text={item.fix} range={range?.after ?? null} tone="good" size={22} /></View>
          <View style={[styles.aiRow, hush]} pointerEvents={micOn ? 'none' : 'auto'}>
            <ListenButton id={`ai-${key}`} text={item.fix} target={target} label={tr('Hear it said right')} />
            <T size={12} color={colors.inkSoft} style={{ flexShrink: 1 }}>{tr('AI voice, not yours.')}</T>
          </View>
        </>
      )}

      <SentenceHelp
        key={help || 'none'}
        open={help}
        onClose={() => setHelp(null)}
        target={target}
        quote={item.quote}
        fix={item.fix}
        showFix={side === 'fix' || item.verified}
        explanation={item.explanation}
        explainedIn={session.explainedIn}
        category={g?.category}
        why={item.why}
        tr={item.tr}
        onSave={(patch) => {
          setExtra((x) => ({ ...x, ...patch }));
          if (session.source !== 'sample') update((it) => ({ ...it, ...patch }));
        }}
      />

      {side === 'said' ? (
        <>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 14, lineHeight: 21 }}>{tr('Can you tell what is off? Flip the card to check.')}</T>
          <Button label={tr('Flip the card')} icon="sync" onPress={() => flip('fix')} style={{ marginTop: 12 }} />
        </>
      ) : (
        <>
          {last && !passed ? (
            <View style={styles.heardBox}>
              <T w="semibold" size={12} color={colors.inkSoft}>{tr('What we heard: {right} of {total} words', { right: last.right, total: last.total })}</T>
              <View style={{ marginTop: 4 }}><Heard words={last.words} size={19} /></View>
              <T size={13} color={colors.ink} style={{ marginTop: 8, lineHeight: 19 }}>{last.repeated ? tr('That still sounds like the old version.') : tr('Not quite yet. Try once more.')}</T>
            </View>
          ) : null}

          {tries.length ? (
            <View style={[{ marginTop: 14, gap: 8 }, hush]} pointerEvents={micOn ? 'none' : 'auto'}>
              <T w="semibold" size={12} color={colors.inkSoft}>{tr('YOUR TRIES')}</T>
              <View style={[styles.tryRow, { backgroundColor: colors.grammarSoft }]}>
                {mine ? <AudioButton compact id={beforeId} audio={session.audio} start={mine.start} end={mine.end} label={tr('Hear yourself say it')} tone="bad" /> : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="semibold" size={11} color={colors.inkSoft}>{tr('Before')}</T>
                  <Marked text={item.quote} range={range?.before ?? null} tone="bad" size={15} />
                </View>
              </View>
              {tries.map((t, i) => (
                <View key={t.id} style={[styles.tryRow, { backgroundColor: t.passed ? colors.goodSoft : colors.cardMuted }]}>
                  <AudioButton compact id={`try-${key}-${t.id}`} audio={t.audio} label={tr('Hear try {n}', { n: i + 1 })} tone={t.passed ? 'good' : 'bad'} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="semibold" size={11} color={colors.inkSoft}>{tr('Try {n}', { n: i + 1 })}</T>
                    <Heard words={t.words} />
                  </View>
                  <View style={[styles.count, t.passed ? { backgroundColor: GOOD_TEXT } : null]}>
                    <T w="bold" size={12} color={t.passed ? colors.white : colors.ink}>{t.right}/{t.total}</T>
                  </View>
                </View>
              ))}
              <T size={11} color={colors.inkSoft}>{tr('Green means the word was heard. It is not a score for pronunciation.')}</T>
            </View>
          ) : null}

          {/* After: the learner's own voice saying it right. Samples have no voice of the learner's to play. */}
          {!sample && item.audioVerified && item.audio ? (
            <View style={[{ marginTop: 12, gap: 8 }, hush]} pointerEvents={micOn ? 'none' : 'auto'}>
              <AudioButton id={`after-${key}`} audio={item.audio} label={tr('Hear your correct version')} tone="good" />
              {mine ? <Button label={tr('Hear the difference')} icon="pulse" variant="dark" disabled={micOn} onPress={difference} /> : null}
            </View>
          ) : null}

          {/* Record the correct version. */}
          <View style={styles.recordRow}>
            <Pressable
              onPress={toggleRecord}
              disabled={micBusy || (micLocked && !take.recording)}
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: checking || micLocked ? 0.6 : 1 })}
              accessibilityRole="button"
              accessibilityLabel={take.recording ? tr('Stop and check') : tr('Record the right version')}
            >
              <View>
                <Animated.View style={[styles.halo, { opacity: take.recording ? 1 : 0, transform: [{ scale: grow(take.level, 0.4) }] }]} />
                <LinearGradient colors={take.recording || take.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
                  {micBusy ? <ActivityIndicator color={colors.white} /> : <Ionicons name={take.recording ? 'stop' : 'mic'} size={26} color={colors.white} />}
                </LinearGradient>
              </View>
            </Pressable>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={15}>
                {checking ? tr('Checking...') : take.stopping ? tr('Saving…') : take.starting ? tr('Starting…') : take.recording ? tr('Listening... tap to check') : item.verified ? tr('Say it again any time') : last ? tr('Try again') : tr('Your turn. Tap and say it.')}
              </T>
              <T size={12} color={colors.inkSoft}>{take.recording ? `${fmtTime(take.seconds)} / ${fmtTime(MAX_SEC)}` : tr('Recording starts only when you tap the mic.')}</T>
            </View>
          </View>
          {take.denied && Platform.OS !== 'web' ? (
            <Pressable onPress={() => Linking.openSettings()} style={{ marginTop: 6 }} accessibilityRole="button">
              <T w="semibold" size={13} color={colors.brand}>{tr('Open settings')}</T>
            </Pressable>
          ) : null}
          {take.error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{take.error}</T> : null}
          <Button label={tr('Look at what I said again')} variant="ghost" disabled={micOn || checking} onPress={() => flip('said')} style={{ marginTop: 6 }} />
        </>
      )}
    </Card>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12, borderWidth: 1.5, borderRadius: radius.xl, padding: 20 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill },
  aiRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  heardBox: { marginTop: 14, padding: 14, borderRadius: radius.lg, backgroundColor: colors.fillerSoft },
  tryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, paddingRight: 10, borderRadius: 18 },
  count: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: colors.white },
  hush: { opacity: 0.45 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  mic: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', ...shadow },
  halo: { position: 'absolute', top: -8, left: -8, width: 80, height: 80, borderRadius: 40, backgroundColor: colors.brandSoft },
});
