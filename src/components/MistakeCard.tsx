// The practice card for one mistake, and the pattern every practice in Lango follows:
// 1. the front shows what the learner said, with their own recording of it;
// 2. the card flips to the right sentence (AI voice, labelled) and why;
// 3. the learner says it; what was heard is shown word by word;
// 4. every try is listed under the one before, so the improvement is seen and heard, before and after.
// Nothing here calls the server until a tap: the flip, the play buttons and the mic are all taps.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, T, fmtDate, fmtTime, tap } from './ui';
import { AudioButton } from './AudioButton';
import { ListenButton } from './Voice';
import { SentenceHelp } from './SentenceHelp';
import { StatusChip, heardText } from './SkillCard';
import { FriendlyError, transcribe } from '@/lib/api';
import { keepRecording, dropRecording } from '@/lib/audioStore';
import { playClip, stopClip, useClip } from '@/lib/clips';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { diffRange, exampleClip } from '@/lib/skillText';
import { useRouter } from 'expo-router';
import { colors, motion, radius, shadow } from '@/lib/theme';
import { grow } from '@/lib/recorderMeter';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useTake } from '@/lib/useTake';
import { checkFix, heardMarks, normWords, type HeardWord } from '@/lib/words';
import { tr } from '@/lib/i18n';
import type { Skill, SkillExample, SkillStatus } from '@/lib/types';

const MAX_SEC = 20;
const DAY = 86400000;
const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const STAGES: { status: SkillStatus; text: string }[] = [
  { status: 'discovered', text: 'New' },
  { status: 'learning', text: 'Learning' },
  { status: 'improving', text: 'Improving' },
  { status: 'mastered', text: 'Mastered' },
];

type Try = { id: string; heard: string; passed: boolean; repeated: boolean; audio: string | null; words: HeardWord[]; right: number; total: number };

/** A sentence with the words between `from` and `to` (counted as spoken words) marked. */
export function Marked({ text, range, tone, size = 24 }: { text: string; range: [number, number] | null; tone: 'bad' | 'good'; size?: number }) {
  const parts = text.split(/(\s+)/);
  // Where each part starts, counted in spoken words.
  const starts: number[] = [];
  parts.reduce((at, part) => { starts.push(at); return at + normWords(part).length; }, 0);
  return (
    <T w="semibold" size={size} style={{ lineHeight: Math.round(size * 1.4) }} content>
      {parts.map((part, i) => {
        const n = normWords(part).length;
        const on = !!range && n > 0 && starts[i] < range[1] && starts[i] + n > range[0];
        return on ? <Text key={i} style={tone === 'bad' ? styles.bad : styles.good}>{part}</Text> : part;
      })}
    </T>
  );
}

/** What was heard: right words in green, other words in red and underlined (so colour is not the only sign). */
export function Heard({ words, size = 15 }: { words: HeardWord[]; size?: number }) {
  return (
    <T w="semibold" size={size} style={{ lineHeight: Math.round(size * 1.45) }} content>
      {words.map((w, i) => <Text key={i} style={w.ok ? styles.wordOk : styles.wordOff}>{i ? ' ' : ''}{w.text}</Text>)}
    </T>
  );
}

export function MistakeCard({ skill, example, now, queueNext, onRight, micLocked, onMic }: {
  skill: Skill;
  example: SkillExample;
  now: number;
  /** The next card of today's practice. */
  queueNext?: () => void;
  /** The sentence was just said right: the screen celebrates it. */
  onRight?: () => void;
  /** Another mic on this screen is on (the exercise under the card), so this one waits. */
  micLocked?: boolean;
  /** Tells the screen when this card's mic turns on and off. */
  onMic?: (on: boolean) => void;
}) {
  const router = useRouter();
  const { sessions, profile, patchProfile, recordSkill, keepWhy } = useStore();
  const from = sessions.find((s) => s.id === example.sessionId);
  const clip = exampleClip(sessions, example);
  const range = diffRange(example.quote, example.fix);
  const take = useTake(MAX_SEC, () => ensureAiConsent(profile, patchProfile));
  const [side, setSide] = useState<'said' | 'fix'>('said');
  const [tries, setTries] = useState<Try[]>([]);
  const [checking, setChecking] = useState(false);
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(1));
  const clipNow = useClip();
  // "Hear the difference": the try to play once the recording from the call has ended. `armed` turns true when
  // that recording really starts, so anything else that stops it (another button, the mic, a file that is gone)
  // calls the second half off instead of leaving it waiting for a later, unrelated play.
  const chain = useRef<{ next: Try; armed: boolean } | null>(null);
  const alive = useRef(true);
  const flipping = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const beforeId = `mc-before-${skill.id}`;
  const last = tries[tries.length - 1];
  const passed = !!last?.passed;
  const best = passed ? last : null;

  useEffect(() => {
    const c = chain.current;
    if (!c) return;
    if (clipNow.playing === beforeId || clipNow.loading === beforeId) { c.armed = true; return; }
    if (!c.armed) return;
    chain.current = null;
    if (clipNow.finished === beforeId && c.next.audio) playClip(`mc-try-${c.next.id}`, c.next.audio);
  }, [clipNow, beforeId]);

  function flip(to: 'said' | 'fix') {
    // Never while the mic is on, starting or saving: the mic and its stop button live on the back of the card.
    if (micOn || checking || flipping.current) return;
    stopClip();
    chain.current = null;
    if (reduced) { setSide(to); return; }
    // The mic cannot be started in the middle of the turn: it would be on with the front of the card showing.
    flipping.current = true;
    Animated.timing(turn, { toValue: 0, duration: motion.fast, useNativeDriver: true }).start(() => {
      setSide(to);
      Animated.timing(turn, { toValue: 1, duration: motion.base, useNativeDriver: true }).start(() => { flipping.current = false; });
    });
  }

  async function toggleRecord() {
    if (checking) return;
    if (take.recording) { take.stop(); return; }
    if (micLocked || flipping.current) return;
    stopClip();
    chain.current = null;
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However the take ends (the stop button, the time limit, leaving the app), what was said is checked.
    const t = await ended;
    if (!t) return;
    setChecking(true);
    let ref: string | null = null;
    try {
      ref = await keepRecording(t.uri, `card-${stamp()}`);
      const res = await transcribe(t.uri, skill.target, true);
      const heard = res.text.trim();
      if (!heard) {
        take.setError(tr('We could not hear enough speech. Try again a little closer to the mic.'));
        dropRecording(ref);
        return;
      }
      const c = checkFix(example.quote, example.fix, heard);
      const id = stamp();
      // The answer is saved even when the learner has already moved to the next card; only the screen is left alone then.
      if (alive.current) setTries((list) => [...list, { id, heard, passed: c.passed, repeated: c.repeatedMistake, audio: ref, ...heardMarks(example.fix, heard) }]);
      // Saying the sentence back counts as a repeated sentence, never as a new one: on its own it cannot make a target mastered.
      recordSkill(skill.id, { id: `card-${id}`, at: Date.now(), via: 'repeat', ok: c.passed, answer: heard, audio: ref, card: { quote: example.quote, fix: example.fix } });
      if (!alive.current) return;
      if (c.passed) onRight?.();
      else tap('light');
    } catch (e) {
      take.setError(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
      dropRecording(ref);
    } finally {
      if (alive.current) setChecking(false);
    }
  }

  function difference() {
    if (!clip || !best?.audio) return;
    chain.current = { next: best, armed: false };
    playClip(beforeId, clip.audio, clip.start, clip.end, { restart: true }).then((ok) => { if (!ok) chain.current = null; });
  }

  const stage = Math.max(0, STAGES.findIndex((s) => s.status === skill.status));
  const days = skill.reviewAt ? Math.max(1, Math.round((skill.reviewAt - now) / DAY)) : 0;
  const micBusy = checking || take.starting || take.stopping;
  const micOn = take.recording || take.starting || take.stopping;
  // While the mic is on nothing else may play: the mic would hear it, and an AI voice must never pass as the learner's.
  const hush = micOn ? styles.hush : null;
  useEffect(() => { onMic?.(micOn); }, [micOn, onMic]);
  useEffect(() => () => onMic?.(false), [onMic]);

  return (
    <Animated.View style={{ transform: [{ scaleX: turn }] }}>
      <View style={styles.deckFar} />
      <View style={styles.deckNear} />
      <Card style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.tag, { backgroundColor: side === 'said' ? colors.grammarSoft : passed ? colors.goodSoft : last ? colors.fillerSoft : colors.goodSoft }]}>
            {passed ? <Ionicons name="checkmark-circle" size={14} color={GOOD_TEXT} /> : null}
            <T w="bold" size={12} color={side === 'said' ? BAD_TEXT : passed || !last ? GOOD_TEXT : colors.ink}>
              {side === 'said' ? tr('YOU SAID') : passed ? tr('You fixed it') : last ? tr('ALMOST THERE') : tr('SAY IT LIKE THIS')}
            </T>
          </View>
          <View style={{ flex: 1 }} />
          <StatusChip skill={skill} now={now} />
        </View>

        {side === 'said' ? (
          <>
            <View style={{ marginTop: 18 }}><Marked text={example.quote} range={range?.before ?? null} tone="bad" /></View>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }}>{heardText(skill)} · {fmtDate(example.at)}</T>
            <AudioButton
              id={beforeId}
              audio={clip?.audio}
              start={clip?.start}
              end={clip?.end}
              label={tr('Hear yourself say it')}
              tone="bad"
              missing={from?.source === 'text' ? tr('You typed this one, so there is no recording of it.') : tr('The recording of this one is not on this device.')}
              style={{ marginTop: 14 }}
            />
            {clip && clip.exact !== 'words' ? <T size={11} color={colors.inkSoft} style={{ marginTop: 4 }}>{tr('The exact moment could not be found, so this plays more of the recording.')}</T> : null}
            <T size={14} color={colors.inkSoft} style={{ marginTop: 18, lineHeight: 21 }}>{tr('Can you tell what is off? Flip the card to check.')}</T>
            <Button label={tr('Flip the card')} icon="sync" onPress={() => flip('fix')} style={{ marginTop: 12 }} />
          </>
        ) : (
          <>
            <View style={{ marginTop: 18 }}><Marked text={example.fix} range={range?.after ?? null} tone="good" /></View>
            <View style={[styles.aiRow, hush]} pointerEvents={micOn ? 'none' : 'auto'}>
              <ListenButton id={`mc-ai-${skill.id}`} text={example.fix} target={skill.target} label={tr('Hear it said right')} />
              <T size={12} color={colors.inkSoft} style={{ flexShrink: 1 }}>{tr('AI voice, not yours.')}</T>
            </View>
            <SentenceHelp
              open="why"
              fixed
              onClose={() => {}}
              target={skill.target}
              quote={example.quote}
              fix={example.fix}
              showFix={false}
              explanation={example.why}
              explainedIn={from?.explainedIn}
              why={skill.why}
              category={skill.category}
              onSave={(x) => { if (x.why) keepWhy(skill.id, x.why); }}
            />

            {last && !passed ? (
              <View style={styles.heardBox}>
                <T w="semibold" size={12} color={colors.inkSoft}>{tr('What we heard: {right} of {total} words', { right: last.right, total: last.total })}</T>
                <View style={{ marginTop: 4 }}><Heard words={last.words} size={20} /></View>
                <T size={13} color={colors.ink} style={{ marginTop: 8, lineHeight: 19 }}>{last.repeated ? tr('The old habit came back.') : tr('Almost there. Try once more.')}</T>
              </View>
            ) : null}

            {tries.length ? (
              <View style={[{ marginTop: 14, gap: 8 }, hush]} pointerEvents={micOn ? 'none' : 'auto'}>
                <T w="semibold" size={12} color={colors.inkSoft}>{tr('YOUR TRIES')}</T>
                <View style={[styles.tryRow, { backgroundColor: colors.grammarSoft }]}>
                  <AudioButton compact id={beforeId} audio={clip?.audio} start={clip?.start} end={clip?.end} label={tr('Hear yourself say it')} tone="bad" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="semibold" size={11} color={colors.inkSoft}>{tr('Before')} · {fmtDate(example.at)}</T>
                    <Marked text={example.quote} range={range?.before ?? null} tone="bad" size={15} />
                  </View>
                </View>
                {tries.map((t, i) => (
                  <View key={t.id} style={[styles.tryRow, { backgroundColor: t.passed ? colors.goodSoft : colors.cardMuted }]}>
                    <AudioButton compact id={`mc-try-${t.id}`} audio={t.audio} label={tr('Hear try {n}', { n: i + 1 })} tone={t.passed ? 'good' : 'bad'} />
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

            {passed ? (
              <>
                {clip && best?.audio ? <Button label={tr('Hear the difference')} icon="pulse" variant="dark" disabled={micOn} onPress={difference} style={{ marginTop: 12 }} /> : null}
                <View style={styles.stages}>
                  {STAGES.map((st, i) => <View key={st.status} style={[styles.stageBar, { backgroundColor: i <= stage ? colors.good : colors.line }]} />)}
                </View>
                <T w="bold" size={13} color={GOOD_TEXT} style={{ marginTop: 6 }}>{tr(STAGES[stage].text)} · {tr('Step {i} of {n}', { i: stage + 1, n: STAGES.length })}</T>
                <T size={13} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 19 }}>
                  {days === 1 ? tr('This card comes back tomorrow. It only counts as mastered after you use it right in new sentences on different days.') : days ? tr('This card comes back in {n} days. It only counts as mastered after you use it right in new sentences on different days.', { n: days }) : tr('It only counts as mastered after you use it right in new sentences on different days.')}
                </T>
                {queueNext ? <Button label={tr('Next mistake')} icon="arrow-forward" onPress={queueNext} style={{ marginTop: 14 }} /> : <T w="semibold" size={14} style={{ marginTop: 14 }}>{tr('Next: use it in a new sentence, below.')}</T>}
                {/* The last card of a practice: the way to the page that plays today's before and after. */}
                {queueNext ? null : <Button label={tr('Listen to how far you came today')} icon="headset" variant="secondary" disabled={micOn} onPress={() => { chain.current = null; stopClip(); router.push('/today'); }} style={{ marginTop: 12 }} />}
              </>
            ) : null}

            {passed ? null : (
            <View style={styles.micRow}>
              <Pressable onPress={toggleRecord} disabled={micBusy || (micLocked && !take.recording)} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: checking || micLocked ? 0.6 : 1 })} accessibilityRole="button" accessibilityLabel={take.recording ? tr('Stop and check') : tr('Say this sentence')}>
                <View>
                  <Animated.View style={[styles.halo, { opacity: take.recording ? 1 : 0, transform: [{ scale: grow(take.level, 0.4) }] }]} />
                  <LinearGradient colors={take.recording || take.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
                    {micBusy ? <ActivityIndicator color={colors.white} /> : <Ionicons name={take.recording ? 'stop' : 'mic'} size={28} color={colors.white} />}
                  </LinearGradient>
                </View>
              </Pressable>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={15}>
                  {checking ? tr('Checking...') : take.stopping ? tr('Saving…') : take.starting ? tr('Starting…') : take.recording ? tr('Listening... tap to check') : last ? tr('Try again') : tr('Your turn. Tap and say it.')}
                </T>
                <T size={12} color={colors.inkSoft}>{take.recording ? `${fmtTime(take.seconds)} / ${fmtTime(MAX_SEC)}` : tr('Recording starts only when you tap the mic.')}</T>
              </View>
            </View>
            )}
            {take.error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{take.error}</T> : null}
            <Button label={tr('Look at what I said again')} variant="ghost" disabled={micOn || checking} onPress={() => flip('said')} style={{ marginTop: 6 }} />
          </>
        )}
      </Card>
    </Animated.View>
  );
}

// Darker than the theme's red and green, so small words on the soft backgrounds stay readable.
export const BAD_TEXT = '#A8201F';
export const GOOD_TEXT = '#146C3A';

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: 20 },
  // Two cards peeking out underneath: this is one card of a deck.
  deckFar: { position: 'absolute', left: 18, right: 18, top: 14, bottom: -8, borderRadius: radius.xl, backgroundColor: '#FBD3DE', transform: [{ rotate: '1.5deg' }] },
  deckNear: { position: 'absolute', left: 9, right: 9, top: 8, bottom: -4, borderRadius: radius.xl, backgroundColor: colors.brandSoft, transform: [{ rotate: '-1deg' }] },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill },
  bad: { color: BAD_TEXT, backgroundColor: colors.grammarSoft, textDecorationLine: 'underline', textDecorationColor: colors.grammar },
  good: { color: GOOD_TEXT, backgroundColor: colors.goodSoft },
  wordOk: { color: GOOD_TEXT },
  wordOff: { color: BAD_TEXT, textDecorationLine: 'underline', textDecorationColor: colors.grammar },
  aiRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  heardBox: { marginTop: 14, padding: 14, borderRadius: radius.lg, backgroundColor: colors.fillerSoft },
  tryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, paddingRight: 10, borderRadius: 18 },
  count: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: colors.white },
  stages: { flexDirection: 'row', gap: 6, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  stageBar: { flex: 1, height: 8, borderRadius: 4 },
  hush: { opacity: 0.45 },
  micRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 },
  mic: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', ...shadow },
  halo: { position: 'absolute', top: -8, left: -8, width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft },
});

