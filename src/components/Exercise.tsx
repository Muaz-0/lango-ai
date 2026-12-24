// The practice exercise for one learning target: a NEW sentence in the learner's native language,
// which they translate in their own words and say (or type). The answer is checked for meaning and
// for the target, any other correct wording passes, and the learner decides how long to keep going.
// A sentence is only asked for when the learner wants one.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, Chip, T, fmtTime, inputText, tap } from './ui';
import { AudioButton } from './AudioButton';
import { FriendlyError, practiceChallenge, practiceEvaluate, practiceWord, transcribe, type Challenge, type PracticeBase, type Verdict } from '@/lib/api';
import { keepRecording, dropRecording } from '@/lib/audioStore';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { colors, fonts, radius, shadow } from '@/lib/theme';
import { grow } from '@/lib/recorderMeter';
import { useTake } from '@/lib/useTake';
import { findSpan, normWords } from '@/lib/words';
import { getNative, tr } from '@/lib/i18n';
import { skillWords } from '@/lib/skillText';
import type { Skill, SkillExample, Span } from '@/lib/types';

const MAX_SEC = 30;
const TOPICS = ['Friends and sports', 'Family', 'Work', 'Travel', 'Everyday life'];
const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

type Result = Verdict & { answer: string; audio: string | null; span: Span | null };
type WordHelp = { word: string; meaning?: string; note?: string; isTarget?: boolean; loading?: boolean; error?: string };

export function Exercise({ skill, example, queueNext, onRight, onConfident, onFinish, onOther, micLocked, onMic }: {
  skill: Skill;
  example: SkillExample | undefined;
  /** Another weak spot waiting in today's practice. */
  queueNext?: () => void;
  /** A sentence was just said right: the screen celebrates it. */
  onRight?: () => void;
  onConfident: (right: number) => void;
  onFinish: (tally: { right: number; wrong: number }) => void;
  /** The learner would rather practice a different target. */
  onOther: () => void;
  /** Another mic on this screen is on (the card above), so this one waits. */
  micLocked?: boolean;
  /** Tells the screen when this exercise's mic turns on and off. */
  onMic?: (on: boolean) => void;
}) {
  const { profile, patchProfile, recordSkill, sessions } = useStore();
  const native = getNative();
  const level = profile?.levels?.[skill.target] ?? sessions.find((s) => (s.target || 'en') === skill.target && s.analysis.level)?.analysis.level ?? 'B1';
  const base: PracticeBase = useMemo(() => ({
    target: skill.target,
    native,
    variety: profile?.variety,
    level,
    skill: { category: skill.category, before: skill.before, after: skill.after, label: skill.label, rule: skill.rule, quote: example?.quote, fix: example?.fix },
  }), [skill, example, native, level, profile?.variety]);

  const consent = () => ensureAiConsent(profile, patchProfile);
  const take = useTake(MAX_SEC, consent);
  const [ch, setCh] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef<string[]>([]);
  const [topic, setTopic] = useState('');
  const [topics, setTopics] = useState(false);
  const [via, setVia] = useState<'voice' | 'text'>('voice');
  const [typed, setTyped] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [misses, setMisses] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [word, setWord] = useState<WordHelp | null>(null);
  const [tally, setTally] = useState({ right: 0, wrong: 0 });
  const busy = loading || checking || take.recording;
  const micOn = take.recording || take.starting || take.stopping;
  useEffect(() => { onMic?.(micOn); }, [micOn, onMic]);
  useEffect(() => () => onMic?.(false), [onMic]);

  const fail = (e: unknown) => (e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));

  async function load(opts: { change?: 'easier' | 'replace' | 'topic'; base?: string; word?: string; topic?: string } = {}) {
    if (loading || !(await consent())) return;
    setLoading(true);
    setError('');
    try {
      const r = await practiceChallenge(base, { avoid: asked.current, topic: opts.topic ?? topic, ...opts });
      if ('isTarget' in r) {
        setWord((w) => (w ? { ...w, isTarget: true, note: r.note || w.note, loading: false } : w));
        return;
      }
      asked.current = [...asked.current, r.prompt].slice(-8);
      setCh(r);
      setResult(null);
      setMisses(0);
      setReveal(false);
      setTyped('');
      setWord(null);
    } catch (e) {
      setError(fail(e));
    } finally {
      setLoading(false);
    }
  }

  async function explain(w: string) {
    if (!ch || busy) return;
    const clean = normWords(w).join(' ');
    if (!clean) return;
    if (word?.word === clean) { setWord(null); return; }
    setWord({ word: clean, loading: true });
    try {
      const r = await practiceWord(base, ch.prompt, clean);
      setWord((cur) => (cur?.word === clean ? { word: clean, ...r } : cur));
    } catch (e) {
      setWord((cur) => (cur?.word === clean ? { word: clean, error: fail(e) } : cur));
    }
  }

  async function check(answer: string, how: 'voice' | 'text', audio: string | null, heardWords?: { w: string; s: number; e: number }[]) {
    if (!ch) return;
    const v = await practiceEvaluate(base, { prompt: ch.prompt, reference: ch.answer, answer, via: how });
    const found = v.part && heardWords?.length ? findSpan(heardWords, v.part) : null;
    const span = found ? { start: found.start, end: found.end } : null;
    setResult({ ...v, answer, audio, span });
    setTally((t) => ({ right: t.right + (v.ok ? 1 : 0), wrong: t.wrong + (v.ok ? 0 : 1) }));
    if (!v.ok) setMisses((m) => m + 1);
    // A right answer in a celebrating screen already buzzes there.
    if (!(v.ok && onRight)) tap(v.ok ? 'success' : 'light');
    // Every answer is kept with its target: what was asked, what was said, and the recording.
    recordSkill(skill.id, { id: `p-${stamp()}`, at: Date.now(), via: how, ok: v.ok, prompt: ch.prompt, answer, part: v.part || undefined, better: v.better || undefined, note: v.feedback || undefined, audio, span });
    if (v.ok) onRight?.();
  }

  async function toggleRecord() {
    if (checking || loading) return;
    if (take.recording) {
      take.stop();
      return;
    }
    if (micLocked) return;
    setResult(null);
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However the take ends (the stop button, the time limit, leaving the app), what was said is checked.
    const t = await ended;
    if (!t) return;
    setChecking(true);
    let ref: string | null = null;
    try {
      ref = await keepRecording(t.uri, `skill-${stamp()}`);
      const res = await transcribe(t.uri, skill.target, true);
      const heard = res.text.trim();
      if (!heard) {
        take.setError(tr('We could not hear enough speech. Try again a little closer to the mic.'));
        dropRecording(ref);
        return;
      }
      await check(heard, 'voice', ref, res.words);
    } catch (e) {
      take.setError(fail(e));
      dropRecording(ref);
    } finally {
      setChecking(false);
    }
  }

  async function sendTyped() {
    const answer = typed.trim();
    if (!answer || checking || !(await consent())) return;
    setChecking(true);
    setError('');
    try { await check(answer, 'text', null); } catch (e) { setError(fail(e)); } finally { setChecking(false); }
  }

  if (!ch) {
    return (
      <Card style={{ marginTop: 16 }}>
        <T w="bold" size={17}>{tr('Now use it in a new sentence')}</T>
        <T size={14} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 21 }}>
          {native === skill.target
            ? tr('Lango gives you a new situation. You say one sentence about it in your own words.')
            : tr('Lango gives you a new sentence in your language. You translate it in your own words and say it.')}
        </T>
        {error ? <T size={13} color={colors.grammar} style={{ marginTop: 10 }}>{error}</T> : null}
        <Button label={tr('Give me a sentence')} icon="sparkles" loading={loading} onPress={() => load()} style={{ marginTop: 14 }} />
      </Card>
    );
  }

  const ok = result?.ok === true;
  return (
    <View style={{ marginTop: 16 }}>
      <Card>
        <T w="semibold" size={12} color={colors.inkSoft}>{native === skill.target ? tr('ANSWER IN ONE SENTENCE') : tr('SAY THIS IN YOUR OWN WORDS')}</T>
        <T w="semibold" size={19} style={{ marginTop: 8, lineHeight: 30 }} content>
          {ch.prompt.split(/(\s+)/).map((part, i) => (/^\s+$/.test(part) || !normWords(part).length
            ? part
            : <Text key={i} onPress={() => { tap(); explain(part); }} style={word?.word === normWords(part).join(' ') ? styles.picked : null} accessibilityRole="button">{part}</Text>))}
        </T>
        <T size={12} color={colors.inkFaint} style={{ marginTop: 6 }}>{tr('Tap a word to see what it means.')}</T>
        {/* What to do, in one line, with the words to use and a sentence of the learner's own as the example. */}
        <View style={styles.use}>
          <T w="semibold" size={12} color={colors.inkSoft}>{tr('USE THIS IN YOUR ANSWER')}</T>
          {skill.after || skill.label ? <T w="bold" size={18} color="#146C3A" content>{skill.after || skillWords(skill)}</T> : null}
          {example?.fix ? <T size={13} color={colors.inkSoft} content>{tr('Like in: {text}', { text: example.fix })}</T> : null}
        </View>

        {word ? (
          <View style={styles.word}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="bold" size={15} style={{ flex: 1 }} content>{word.meaning ? `${word.word} = ${word.meaning}` : word.word}</T>
              <Pressable onPress={() => setWord(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Close')}><Ionicons name="close" size={17} color={colors.inkSoft} /></Pressable>
            </View>
            {word.loading ? <ActivityIndicator size="small" color={colors.inkSoft} style={{ alignSelf: 'flex-start', marginTop: 6 }} /> : null}
            {word.error ? <T size={13} color={colors.grammar} style={{ marginTop: 4 }}>{word.error}</T> : null}
            {word.note ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }} content>{word.note}</T> : null}
            {word.isTarget ? (
              <>
                <T size={13} color={colors.ink} style={{ marginTop: 6 }}>{tr('This word is the part you are practicing, so Lango will not swap it or give it away.')}</T>
                <Pressable onPress={() => { tap(); onOther(); }} hitSlop={8} accessibilityRole="button" style={{ marginTop: 8 }}>
                  <T w="semibold" size={13} color={colors.brand}>{tr('Practice a different target instead')}</T>
                </Pressable>
              </>
            ) : !word.loading && !word.error ? (
              <Pressable onPress={() => { tap(); load({ change: 'replace', base: ch.prompt, word: word.word }); }} disabled={busy} hitSlop={8} accessibilityRole="button" style={{ marginTop: 8, opacity: busy ? 0.5 : 1 }}>
                <T w="semibold" size={13} color={colors.brand}>{tr('Use a simpler word instead')}</T>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.tools}>
          <Chip label={tr('Change sentence')} icon="shuffle" onPress={() => { if (!busy) load(); }} />
          <Chip label={tr('Make it easier')} icon="trending-down" onPress={() => { if (!busy) load({ change: 'easier', base: ch.prompt }); }} />
          <Chip label={tr('Change topic')} icon="albums" active={topics} onPress={() => setTopics((v) => !v)} />
        </View>
        {topics ? (
          <View style={[styles.tools, { marginTop: 8 }]}>
            {TOPICS.map((tp) => <Chip key={tp} label={tr(tp)} color={colors.accent} active={topic === tp} onPress={() => { if (busy) return; setTopic(tp); load({ change: 'topic', topic: tp }); }} />)}
          </View>
        ) : null}
        {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 12, alignSelf: 'flex-start' }} /> : null}
        {error ? <T size={13} color={colors.grammar} style={{ marginTop: 10 }}>{error}</T> : null}
      </Card>

      {/* Answer: speak or type. */}
      <Card style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label={tr('Speak')} icon="mic" active={via === 'voice'} onPress={() => { if (!take.recording) setVia('voice'); }} />
          <Chip label={tr('Type')} icon="create" active={via === 'text'} onPress={() => { if (!take.recording) setVia('text'); }} />
        </View>
        {via === 'voice' ? (
          <View style={styles.recordRow}>
            <Pressable onPress={toggleRecord} disabled={checking || loading || take.starting || take.stopping || (micLocked && !take.recording)} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: checking || loading || micLocked ? 0.6 : 1 })} accessibilityRole="button" accessibilityLabel={take.recording ? tr('Stop and check') : tr('Record your answer')}>
              <View>
                <Animated.View style={[styles.halo, { opacity: take.recording ? 1 : 0, transform: [{ scale: grow(take.level, 0.4) }] }]} />
                <LinearGradient colors={take.recording || take.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
                  {checking || take.starting || take.stopping ? <ActivityIndicator color={colors.white} /> : <Ionicons name={take.recording ? 'stop' : 'mic'} size={26} color={colors.white} />}
                </LinearGradient>
              </View>
            </Pressable>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={15}>{checking ? tr('Checking...') : take.stopping ? tr('Saving…') : take.starting ? tr('Starting…') : take.recording ? tr('Listening... tap to check') : tr('Record your answer')}</T>
              <T size={12} color={colors.inkSoft}>{take.recording ? `${fmtTime(take.seconds)} / ${fmtTime(MAX_SEC)}` : tr('Recording starts only when you tap the mic.')}</T>
            </View>
          </View>
        ) : (
          <View style={{ marginTop: 12 }}>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              placeholder={tr('Type your sentence')}
              placeholderTextColor={colors.inkFaint}
              style={[styles.input, inputText(typed, '', true)]}
              multiline
              maxLength={400}
              accessibilityLabel={tr('Type your sentence')}
            />
            <Button label={tr('Check my answer')} icon="checkmark" loading={checking} disabled={!typed.trim()} onPress={sendTyped} style={{ marginTop: 10 }} />
          </View>
        )}
        {take.error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{take.error}</T> : null}
      </Card>

      {result ? (
        <Card style={{ marginTop: 12, borderWidth: 1.5, borderColor: ok ? colors.good : colors.grammar }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name={ok ? 'checkmark-circle' : 'refresh-circle'} size={24} color={ok ? colors.good : colors.grammar} />
            <T w="bold" size={16} color={ok ? colors.good : colors.grammar} style={{ flex: 1 }}>
              {ok ? tr('You used it right!') : result.repeated ? tr('The old habit came back.') : result.meaning === 'no' ? tr('That says something different.') : tr('Almost. One part needs fixing.')}
            </T>
          </View>
          <T w="semibold" size={11} color={colors.inkFaint} style={{ marginTop: 10 }}>{via === 'voice' && result.audio ? tr('WE HEARD') : tr('YOUR ANSWER')}</T>
          <Marked text={result.answer} part={ok ? '' : result.part} />
          {result.feedback ? <T size={14} style={{ marginTop: 8, lineHeight: 21 }} content>{result.feedback}</T> : null}
          {!ok && result.hint ? (
            <View style={styles.hint}>
              <Ionicons name="bulb-outline" size={16} color={colors.gold} style={{ marginTop: 2 }} />
              <T size={13} color={colors.ink} style={{ flex: 1 }} content>{result.hint}</T>
            </View>
          ) : null}
          {/* The right form of the wrong part comes only after a second miss; the full answer only when asked for. */}
          {!ok && misses >= 2 && result.better ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8 }}>
              <Ionicons name="checkmark-circle" size={16} color={colors.good} style={{ marginTop: 2 }} />
              <T w="semibold" size={14} color={colors.good} style={{ flex: 1 }} content>{result.better}</T>
            </View>
          ) : null}
          {result.audio ? (
            <AudioButton
              id={`ans-${result.audio}`}
              audio={result.audio}
              start={!ok ? result.span?.start : undefined}
              end={!ok ? result.span?.end : undefined}
              label={!ok && result.span ? tr('Hear that part of your answer') : tr('Hear your answer')}
              tone={ok ? 'good' : 'bad'}
              style={{ marginTop: 10 }}
            />
          ) : null}
          {!ok && misses >= 2 ? (
            reveal
              ? <T size={14} color={colors.inkSoft} style={{ marginTop: 10 }} content>{tr('One way to say it: {answer}', { answer: ch.answer })}</T>
              : (
                <Pressable onPress={() => { tap(); setReveal(true); }} hitSlop={8} accessibilityRole="button" style={{ marginTop: 10 }}>
                  <T w="semibold" size={13} color={colors.brand}>{tr('Show me one way to say it')}</T>
                </Pressable>
              )
          ) : null}
          {!ok && misses >= 3 ? <T size={13} color={colors.inkSoft} style={{ marginTop: 8 }}>{tr('Still tricky? Try an easier sentence. There is no rush.')}</T> : null}

          <View style={{ marginTop: 14, gap: 8 }}>
            {ok
              ? (
                <>
                  {queueNext ? <Button label={tr('Next mistake')} icon="arrow-forward" onPress={queueNext} /> : null}
                  <Button label={tr('Practice more')} icon="add-circle" variant={queueNext ? 'secondary' : 'primary'} onPress={() => load()} loading={loading} />
                </>
              )
              : (
                <>
                  <Button label={tr('Try again')} icon="refresh" onPress={() => { setResult(null); setTyped(''); }} />
                  {misses >= 3 ? <Button label={tr('Make it easier')} icon="trending-down" variant="secondary" loading={loading} onPress={() => load({ change: 'easier', base: ch.prompt })} /> : null}
                  <Button label={tr('Practice more')} icon="add-circle" variant="secondary" onPress={() => load()} loading={loading} />
                </>
              )}
            <Button label={tr('Change sentence')} icon="shuffle" variant="secondary" onPress={() => { const next = TOPICS[(TOPICS.indexOf(topic) + 1) % TOPICS.length]; setTopic(next); load({ change: 'topic', topic: next }); }} />
            <Button label={tr("I'm confident")} icon="ribbon" variant="dark" onPress={() => onConfident(tally.right)} />
            {queueNext && !ok ? <Button label={tr('Next mistake')} icon="arrow-forward" variant="secondary" onPress={queueNext} /> : null}
            <Button label={tr('Finish for now')} variant="ghost" onPress={() => onFinish(tally)} />
          </View>
        </Card>
      ) : null}
    </View>
  );
}

/** The answer with the wrong words marked, when they were found in it. */
function Marked({ text, part }: { text: string; part: string }) {
  const at = part ? text.toLowerCase().indexOf(part.toLowerCase()) : -1;
  if (at < 0) return <T size={15} style={{ marginTop: 2 }} content>{text}</T>;
  return (
    <T size={15} style={{ marginTop: 2 }} content>
      {text.slice(0, at)}
      <Text style={{ color: colors.grammar, backgroundColor: colors.grammarSoft, fontWeight: '700' }}>{text.slice(at, at + part.length)}</Text>
      {text.slice(at + part.length)}
    </T>
  );
}

const styles = StyleSheet.create({
  use: { marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.goodSoft, gap: 2 },
  picked: { backgroundColor: colors.goldSoft, color: colors.ink },
  word: { marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  mic: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', ...shadow },
  halo: { position: 'absolute', top: -8, left: -8, width: 76, height: 76, borderRadius: 38, backgroundColor: colors.brandSoft },
  input: { minHeight: 70, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.line, padding: 12, fontSize: 16, fontFamily: fonts.regular, color: colors.ink, textAlignVertical: 'top' },
  hint: { flexDirection: 'row', gap: 6, marginTop: 10, padding: 10, borderRadius: radius.md, backgroundColor: colors.goldSoft },
});
