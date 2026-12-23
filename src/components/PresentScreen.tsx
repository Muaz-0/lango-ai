// Practice your presentation. Two ways in: with a presentation (its text is pasted, or read from a .pptx
// on this device) or without one (a topic and an audience, then improvise). Then the stage: the lights go
// down, a drawn audience is listening, and the person speaks. Recording starts with a tap on the microphone.
// When they stop, their words are written down and coached by the AI twice, side by side: the usual analysis
// (saved as a session, so it counts everywhere) and presentation coaching (how it went, sentences to say
// better, and the same talk arranged better slide by slide). Pace is measured from the take, not guessed.
// Nothing is sent before the take ends, and the take itself asks for the AI agreement first.
import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { Button, Chip, T, fmtTime, inputText, tap } from './ui';
import { FriendlyError, hasApi, practicePresent, transcribe, type PresentCoach } from '@/lib/api';
import { countWords } from '@/lib/analysis';
import { ensureAiConsent } from '@/lib/consent';
import { buildSession } from '@/lib/pipeline';
import { grow } from '@/lib/recorderMeter';
import { canReadFiles, pickSlides } from '@/lib/slidesText';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useTake, type Take } from '@/lib/useTake';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon, getNative } from '@/lib/i18n';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

type Step = 'choose' | 'ready' | 'improv' | 'stage' | 'working' | 'result';
const AUDIENCES = [
  { key: 'team', label: 'My team' },
  { key: 'managers', label: 'Managers' },
  { key: 'customers', label: 'Customers' },
  { key: 'investors', label: 'Investors' },
  { key: 'class', label: 'A class' },
] as const;
type Audience = (typeof AUDIENCES)[number]['key'];
type Result = { sessionId: string | null; overall: number | null; coach: PresentCoach | null; coachError: string; words: number; seconds: number; wpm: number | null; fillers: number | null };

const NATIVE = Platform.OS !== 'web';
const MIN_WORDS = 25;
const flat = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, ' ').trim()} `;

export default function PresentScreen() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { profile, patchProfile, addSession } = useStore();
  const { target, variety } = usePracticeLanguage();
  const [step, setStep] = useState<Step>('choose');
  const [have, setHave] = useState(false);
  const [slides, setSlides] = useState('');
  const [fileNote, setFileNote] = useState('');
  const [topic, setTopic] = useState('');
  const [audience, setAudience] = useState<Audience>('team');
  const [minutes, setMinutes] = useState(2);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const take = useTake(minutes * 60, () => ensureAiConsent(profile, patchProfile), true);
  // A take that could not be written down is kept, and the words of the last one, so nothing has to be said twice.
  const [failedTake, setFailedTake] = useState<Take | null>(null);
  const [said, setSaid] = useState<{ text: string; seconds: number } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const { width } = useWindowDimensions();

  async function askCoach(text: string, seconds: number): Promise<{ c: PresentCoach | null; e: string }> {
    try {
      const c = await practicePresent({ target, native: getNative(), variety, transcript: text, slides: have ? slides.trim() : undefined, topic: have ? undefined : topic.trim(), audience, seconds });
      // Only sentences the person really said are shown as "you said" (the server checks this too).
      const heard = flat(text);
      return { c: { ...c, better: c.better.filter((b) => heard.includes(flat(b.said))) }, e: '' };
    } catch (e) {
      return { c: null, e: e instanceof FriendlyError ? e.message : t('The coach is busy. Please try again.') };
    }
  }

  async function retryCoach() {
    if (!said || retrying) return;
    tap();
    setRetrying(true);
    const { c, e } = await askCoach(said.text, said.seconds);
    setResult((r) => (r ? { ...r, coach: c, coachError: e } : r));
    setRetrying(false);
  }

  const back = () => {
    tap();
    if (take.recording) take.stop(true);
    if (step === 'ready' || step === 'improv') return setStep('choose');
    if (step === 'stage') return setStep(have ? 'ready' : 'improv');
    if (router.canGoBack()) router.back(); else router.replace('/learn');
  };

  async function chooseFile() {
    tap();
    setFileNote('');
    try {
      const f = await pickSlides();
      if (!f) return;
      setSlides(f.text.slice(0, 5000));
      setFileNote(t(f.text.length > 5000 ? 'Read from {name}. It is long, so only the first part is used.' : 'Read from {name}. Check the text below.', { name: f.name }));
    } catch {
      setFileNote(t('Lango could not read that file. Use a PowerPoint (.pptx) or text file, or paste the text.'));
    }
  }

  /** The take ended (stop button, time limit or leaving the app): write it down and coach it. */
  async function finish(done: Take | null) {
    if (!done) return;
    setStep('working');
    setError('');
    setFailedTake(null);
    try {
      const heard = await transcribe(done.uri, target, true);
      const text = heard.text.trim();
      const words = countWords(text);
      if (words < MIN_WORDS) {
        setError(t('That was too short to coach. Speak for at least half a minute.'));
        return setStep('stage');
      }
      const seconds = Math.round(heard.duration || done.duration);
      setSaid({ text, seconds });
      const [session, coach] = await Promise.all([
        buildSession({ transcript: text, segments: heard.segments, context: 'presentation', source: 'voice', durationSec: seconds, target, variety, audioUri: done.uri, words: heard.words }),
        askCoach(text, seconds),
      ]);
      addSession(session);
      const analysed = !session.aiError;
      setResult({
        sessionId: session.id,
        overall: analysed ? session.analysis.overall : null,
        coach: coach.c, coachError: coach.e, words, seconds,
        wpm: seconds >= 10 ? Math.round((words / seconds) * 60) : null,
        fillers: analysed ? session.analysis.fillers.reduce((a, f) => a + (f.count || 0), 0) : null,
      });
      setStep('result');
      tap('success');
    } catch (e) {
      setFailedTake(done);
      setError(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
      setStep('stage');
    }
  }

  async function startTake() {
    setError('');
    if (!(await take.start())) return;
    setFailedTake(null);
    tap('medium');
    // However the take ends, it is handled the same way.
    take.next().then(finish);
  }

  const dark = step === 'stage' || step === 'working';
  const content = { padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, width: '100%' as const, maxWidth: 720, alignSelf: 'center' as const };

  if (dark) {
    return (
      <LinearGradient colors={take.recording || step === 'working' ? ['#070812', '#151836'] : ['#0E1020', '#23284A']} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[content, { flexGrow: 1 }]} showsVerticalScrollIndicator={false}>
          {step === 'stage' && !take.recording ? <BackButton onPress={back} dark /> : <View style={{ height: 44 }} />}
          <Stage on={take.recording} still={reduced} />
          {step === 'working' ? (
            <View style={{ alignItems: 'center', marginTop: 24 }} accessibilityLiveRegion="polite">
              <T w="bold" size={20} color={colors.white} style={{ textAlign: 'center' }}>{t('Listening back to your presentation')}</T>
              <T size={14} color="rgba(255,255,255,0.75)" style={{ textAlign: 'center', marginTop: 6 }}>{t('Writing down what you said and preparing your coaching. This can take up to a minute.')}</T>
            </View>
          ) : (
            <>
              <T w="bold" size={21} color={colors.white} style={{ textAlign: 'center', marginTop: 18, lineHeight: 28 }}>
                {take.recording ? t('They are listening. Go on.') : t('The stage is yours')}
              </T>
              <T size={14} color="rgba(255,255,255,0.75)" style={{ textAlign: 'center', marginTop: 4 }}>
                {take.recording ? `${fmtTime(take.seconds)} / ${fmtTime(minutes * 60)}` : t('Tap the microphone and start. Your time: {n} min. The audience is a drawing, to set the scene.', { n: minutes })}
              </T>
              {have && slides.trim() ? (
                <ScrollView style={styles.notes} nestedScrollEnabled>
                  <T w="semibold" size={11} color="rgba(255,255,255,0.6)">{t('YOUR SLIDES')}</T>
                  <T size={14} color={colors.white} style={{ marginTop: 4, lineHeight: 21 }} content>{slides.trim()}</T>
                </ScrollView>
              ) : !have && topic.trim() ? (
                <View style={styles.notes}><T w="semibold" size={11} color="rgba(255,255,255,0.6)">{t('YOUR TOPIC')}</T><T size={15} color={colors.white} style={{ marginTop: 4 }} content>{topic.trim()}</T></View>
              ) : null}
              {error || take.error ? <T size={13} color="#FFB3C6" style={{ textAlign: 'center', marginTop: 12 }} accessibilityLiveRegion="polite">{error || take.error}</T> : null}
              {failedTake && !take.recording ? <Button label={t('Try again')} icon="refresh" onPress={() => finish(failedTake)} style={{ marginTop: 10, alignSelf: 'center' }} /> : null}
              <View style={{ alignItems: 'center', marginTop: 22 }}>
                <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                  {take.recording ? <Animated.View style={[styles.halo, { transform: [{ scale: grow(take.level, 0.5) }] }]} /> : null}
                  <Pressable
                    onPress={() => (take.recording ? take.stop() : startTake())}
                    accessibilityRole="button"
                    accessibilityLabel={t(take.recording ? 'Stop recording' : 'Start recording')}
                    style={({ pressed }) => [styles.mic, take.recording && { backgroundColor: colors.white }, { transform: [{ scale: pressed ? 0.95 : 1 }] }]}
                  >
                    <Ionicons name={take.recording ? 'stop' : 'mic'} size={34} color={take.recording ? colors.brand : colors.white} />
                  </Pressable>
                </View>
                <T w="semibold" size={13} color="rgba(255,255,255,0.8)" style={{ marginTop: 10 }}>{t(take.recording ? 'Tap to finish' : 'Tap to start')}</T>
              </View>
            </>
          )}
        </ScrollView>
      </LinearGradient>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <BackButton onPress={back} />
        {step === 'choose' ? (
          <>
            <T w="extrabold" size={27} style={{ marginTop: 14, lineHeight: 35 }} accessibilityRole="header">{t('Practice your presentation')}</T>
            <T size={15} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 22 }}>{t('Say it out loud here first, and walk into the real one more confident.')}</T>
            <Choice icon="document-text" title={t('I have a presentation')} sub={t('Bring its text. Speak it, then see how you said it and what to say better.')} onPress={() => { tap(); setHave(true); setStep('ready'); }} />
            <Choice icon="sparkles" title={t('I have no presentation')} sub={t('Pick a topic and an audience, and improvise. Lango arranges it into slides for you.')} onPress={() => { tap(); setHave(false); setStep('improv'); }} />
            {!hasApi ? <T size={13} color={colors.brandDark} style={{ marginTop: 14 }}>{t('The AI coach is not connected in this build.')}</T> : null}
          </>
        ) : null}

        {step === 'ready' ? (
          <>
            <T w="extrabold" size={24} style={{ marginTop: 14 }} accessibilityRole="header">{t('Your presentation')}</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 21 }}>
              {t(canReadFiles ? 'Choose a PowerPoint (.pptx) or text file, or paste the text of your slides. The file is read on this device.' : 'Paste the text of your slides here.')}
            </T>
            {canReadFiles ? <Button label={t('Choose a file')} icon="cloud-upload" variant="secondary" onPress={chooseFile} style={{ marginTop: 14 }} /> : null}
            {fileNote ? <T size={13} color={colors.inkSoft} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{fileNote}</T> : null}
            <TextInput
              value={slides}
              onChangeText={(v) => setSlides(v.slice(0, 5000))}
              placeholder={t('Slide 1: ...')}
              placeholderTextColor={colors.inkFaint}
              multiline
              accessibilityLabel={t('The text of your slides')}
              style={[styles.input, { minHeight: 180, textAlignVertical: 'top' }, inputText(slides, '', true)]}
            />
            <Pickers t={t} audience={audience} setAudience={setAudience} minutes={minutes} setMinutes={setMinutes} />
            <Button label={t('Go on stage')} icon="easel" onPress={() => { tap(); setStep('stage'); }} disabled={slides.trim().length < 20 || !hasApi} style={{ marginTop: 20 }} />
          </>
        ) : null}

        {step === 'improv' ? (
          <>
            <T w="extrabold" size={24} style={{ marginTop: 14 }} accessibilityRole="header">{t('Improvise a presentation')}</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('What is it about?')}</T>
            <TextInput
              value={topic}
              onChangeText={(v) => setTopic(v.slice(0, 120))}
              placeholder={t('For example: why we should launch in March')}
              placeholderTextColor={colors.inkFaint}
              accessibilityLabel={t('What is it about?')}
              style={[styles.input, inputText(topic, '', true)]}
            />
            <Pickers t={t} audience={audience} setAudience={setAudience} minutes={minutes} setMinutes={setMinutes} />
            <Button label={t('Go on stage')} icon="easel" onPress={() => { tap(); setStep('stage'); }} disabled={topic.trim().length < 3 || !hasApi} style={{ marginTop: 20 }} />
          </>
        ) : null}

        {step === 'result' && result ? (
          <>
            <T w="extrabold" size={25} style={{ marginTop: 14 }} accessibilityRole="header">{t('How your presentation went')}</T>
            <View style={[styles.stats, width < 400 && { flexWrap: 'wrap' }]}>
              <Stat half={width < 400} value={fmtTime(result.seconds)} label={t('speaking')} />
              <Stat half={width < 400} value={String(result.words)} label={t('words')} />
              <Stat half={width < 400} value={result.wpm != null ? String(result.wpm) : '-'} label={t('words a minute')} />
              <Stat half={width < 400} value={result.fillers != null ? String(result.fillers) : '-'} label={t('filler words')} />
            </View>
            {result.overall != null ? <T size={13} color={colors.inkSoft} style={{ marginTop: 8 }}>{t('Speaking score for this take: {n} out of 10.', { n: result.overall.toFixed(1) })}</T> : null}

            {result.coach ? (
              <>
                {result.coach.verdict ? <View style={[styles.card, { marginTop: 14 }]}><T size={15} style={{ lineHeight: 23 }} content>{result.coach.verdict}</T></View> : null}
                {result.coach.strengths.length ? <List title={t('What worked')} icon="checkmark-circle" color={colors.good} items={result.coach.strengths} /> : null}
                {result.coach.improve.length ? <List title={t('Change next time')} icon="arrow-up-circle" color={colors.filler} items={result.coach.improve} /> : null}
                {result.coach.better.length ? (
                  <>
                    <T w="bold" size={18} style={{ marginTop: 22 }}>{t('Say it better')}</T>
                    {result.coach.better.map((b, k) => (
                      <View key={k} style={[styles.card, { marginTop: 10 }]}>
                        <T w="semibold" size={11} color={colors.inkFaint}>{t('YOU SAID')}</T>
                        <T size={15} color={colors.inkSoft} style={{ marginTop: 2 }} content>{b.said}</T>
                        <T w="semibold" size={11} color={colors.inkFaint} style={{ marginTop: 10 }}>{t('SAY IT LIKE THIS')}</T>
                        <T w="semibold" size={16} color={colors.good} style={{ marginTop: 2 }} content>{b.better}</T>
                        {b.why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }} content>{b.why}</T> : null}
                      </View>
                    ))}
                  </>
                ) : null}
                {result.coach.slides.length ? (
                  <>
                    <T w="bold" size={18} style={{ marginTop: 22 }}>{t('Your presentation, arranged better')}</T>
                    <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('Written by the AI from what you said. Check the facts before you use it.')}</T>
                    {result.coach.slides.map((s, k) => (
                      <View key={k} style={[styles.card, styles.slide]}>
                        <View style={styles.slideNo}><T w="bold" size={12} color={colors.white}>{k + 1}</T></View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T w="bold" size={16} content>{s.title}</T>
                          {s.points.map((x, i) => (
                            <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}><T size={14} color={colors.inkFaint}>•</T><T size={14} color={colors.inkSoft} style={{ flex: 1 }} content>{x}</T></View>
                          ))}
                          {s.say ? <View style={styles.say}><Ionicons name="mic" size={14} color={colors.brand} /><T w="medium" size={14} style={{ flex: 1 }} content>{s.say}</T></View> : null}
                        </View>
                      </View>
                    ))}
                  </>
                ) : null}
              </>
            ) : (
              <View style={[styles.card, { marginTop: 14 }]}>
                <T size={14} color={colors.brandDark}>{result.coachError || t('The coach is busy. Please try again.')}</T>
                <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{t(result.overall != null ? 'Your take is saved. Its analysis is in your sessions.' : 'Your take is saved, with only the quick check made on this device.')}</T>
                <Button label={t('Try the coaching again')} icon="refresh" variant="secondary" loading={retrying} onPress={retryCoach} style={{ marginTop: 10 }} />
              </View>
            )}

            {result.sessionId ? <Button label={t('See the full analysis')} icon="document-text" variant="secondary" onPress={() => router.push(`/session/${result.sessionId}`)} style={{ marginTop: 20 }} /> : null}
            <Button label={t('Practice it again')} icon="refresh" onPress={() => { tap(); setResult(null); setStep('stage'); }} style={{ marginTop: 10 }} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function BackButton({ onPress, dark }: { onPress: () => void; dark?: boolean }) {
  const { t } = useT();
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={[styles.back, dark && { backgroundColor: 'rgba(255,255,255,0.12)' }]}>
      <Ionicons name={dirIcon('chevron-back')} size={22} color={dark ? colors.white : colors.ink} />
    </Pressable>
  );
}

function Choice({ icon, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.card, styles.choice, { opacity: pressed ? 0.9 : 1 }]}>
      <LinearGradient colors={[colors.violet1, colors.violet2]} style={styles.choiceIcon}><Ionicons name={icon} size={24} color={colors.white} /></LinearGradient>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={17}>{title}</T>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{sub}</T>
      </View>
      <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
    </Pressable>
  );
}

function Pickers({ t, audience, setAudience, minutes, setMinutes }: { t: (s: string, v?: Record<string, string | number>) => string; audience: Audience; setAudience: (a: Audience) => void; minutes: number; setMinutes: (n: number) => void }) {
  return (
    <>
      <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 18 }}>{t('Who is listening?')}</T>
      <View style={styles.chips}>{AUDIENCES.map((a) => <Chip key={a.key} style={styles.chip} label={t(a.label)} active={audience === a.key} onPress={() => setAudience(a.key)} />)}</View>
      <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 14 }}>{t('How long?')}</T>
      <View style={styles.chips}>{[1, 2, 3].map((n) => <Chip key={n} style={styles.chip} label={t('{n} min', { n })} active={minutes === n} onPress={() => setMinutes(n)} />)}</View>
    </>
  );
}

function Stat({ value, label, half }: { value: string; label: string; half: boolean }) {
  return (
    <View style={[styles.stat, half && { flexBasis: '46%' }]}>
      <T w="extrabold" size={20} numberOfLines={1}>{value}</T>
      <T size={11} color={colors.inkSoft} numberOfLines={2} style={{ textAlign: 'center', lineHeight: 14 }}>{label}</T>
    </View>
  );
}

function List({ title, icon, color, items }: { title: string; icon: keyof typeof Ionicons.glyphMap; color: string; items: string[] }) {
  return (
    <View style={[styles.card, { marginTop: 10 }]}>
      <T w="bold" size={15}>{title}</T>
      {items.map((x, k) => (
        <View key={k} style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Ionicons name={icon} size={17} color={color} /><T size={14} style={{ flex: 1, lineHeight: 21 }} content>{x}</T></View>
      ))}
    </View>
  );
}

const ROWS = [
  { y: 96, n: 7, r: 13, fill: '#2B3160' },
  { y: 122, n: 6, r: 16, fill: '#222750' },
  { y: 154, n: 5, r: 20, fill: '#191D40' },
];

/**
 * The room: two spotlights and three rows of people seen from the stage. Before the take they are dim;
 * when the take starts the lights come up on them and they sway a little, as people who listen do.
 * A drawing, not real listeners. Still with reduced motion. In a browser the sway is a CSS animation: driven
 * from JavaScript it cost more than the recording itself. Memoised, so the clock does not redraw the room.
 */
const Stage = memo(function Stage({ on, still }: { on: boolean; still: boolean }) {
  const [lit] = useState(() => new Animated.Value(0));
  const [sway] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) { lit.setValue(on ? 1 : 0); return; }
    const a = Animated.timing(lit, { toValue: on ? 1 : 0, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [on, still, lit]);
  useEffect(() => {
    if (!NATIVE || !on || still) { sway.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(sway, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(sway, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, still, sway]);
  return (
    <View style={styles.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width="100%" height="100%" viewBox="0 0 320 190" style={StyleSheet.absoluteFill}>
        <Path d="M70 0 L150 0 L210 190 L10 190 Z" fill="#FFFFFF" opacity={0.05} />
        <Path d="M170 0 L250 0 L310 190 L110 190 Z" fill="#FFFFFF" opacity={0.05} />
        <Rect x={0} y={0} width={320} height={10} fill="#000000" opacity={0.35} />
        <Circle cx={110} cy={8} r={7} fill="#FFE9A8" /><Circle cx={210} cy={8} r={7} fill="#FFE9A8" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: lit.interpolate({ inputRange: [0, 1], outputRange: [0.28, 1] }) }, NATIVE && { transform: [{ translateX: sway.interpolate({ inputRange: [0, 1], outputRange: [-2, 2] }) }] }]}>
        <View style={[StyleSheet.absoluteFill, !NATIVE && on && !still && styles.swayWeb]}>
        <Svg width="100%" height="100%" viewBox="0 0 320 190">
          {ROWS.map((row) => Array.from({ length: row.n }, (_, k) => {
            const cx = 160 + (k - (row.n - 1) / 2) * (row.r * 2.9);
            return (
              <Path key={`${row.y}-${k}`} d={`M${cx - row.r * 1.5} 190 C${cx - row.r * 1.5} ${row.y + row.r * 1.5} ${cx - row.r} ${row.y + row.r * 1.1} ${cx} ${row.y + row.r * 1.1} C${cx + row.r} ${row.y + row.r * 1.1} ${cx + row.r * 1.5} ${row.y + row.r * 1.5} ${cx + row.r * 1.5} 190 Z M${cx - row.r} ${row.y} a${row.r} ${row.r} 0 1 0 ${row.r * 2} 0 a${row.r} ${row.r} 0 1 0 ${-row.r * 2} 0`} fill={row.fill} />
            );
          }))}
          <Ellipse cx={160} cy={190} rx={170} ry={10} fill="#0B0D1F" />
        </Svg>
        </View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  choiceIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  input: { marginTop: 12, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 14, fontSize: 15, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  stage: { alignSelf: 'stretch', aspectRatio: 320 / 190, maxHeight: 300, marginTop: 8, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#0B0D1F' },
  swayWeb: { animationKeyframes: [{ '0%': { transform: 'translateX(-2px)' }, '50%': { transform: 'translateX(2px)' }, '100%': { transform: 'translateX(-2px)' } }], animationDuration: '5200ms', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' } as any,
  chip: { minHeight: 44 },
  notes: { marginTop: 14, maxHeight: 150, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.md, padding: 14 },
  halo: { position: 'absolute', width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(236,45,94,0.35)' },
  mic: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 4, ...shadow },
  slide: { flexDirection: 'row', gap: 12, marginTop: 10 },
  slideNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.violet1, alignItems: 'center', justifyContent: 'center' },
  say: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 10, backgroundColor: colors.brandSoft, borderRadius: radius.sm, padding: 10 },
});
