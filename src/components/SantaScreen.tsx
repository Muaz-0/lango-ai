// Meeting Santa: the first conversation. A drawn Santa in Lango's colours with falling snow, and a short
// voice conversation where the person taps the microphone to answer and taps again when done, or types.
// (The owner chose this drawn version on 22 December 2026 over the later 3D ones, and on 23 December asked
// for Lango's colours instead of the night sky, a Santa who says little, and a more cinematic goodbye.)
// Every line he says comes from the live coach (api/agent.js, step "santa"), so he reacts to what was really
// said and remembers the conversation. His voice is the Santa voice of the server (or the device's own voice
// when that cannot be reached), and his mouth follows it.
// The answers are really used: they are coached like any recording and become the person's first session.
// When he is done, he says that he is putting the answers in his bag while the answers fly into it, boards
// his sleigh and flies off saying goodbye (SantaFarewell); the Lango logo appears, his notes are saved to the
// profile, and the introduction follows.
// Skip is visible all the time. Skipping the conversation saves nothing: no profile is made up, and he can
// be met later from Profile.
// The route (src/app/santa.tsx) loads this file only when it opens.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, KeyboardAvoidingView, type LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Logo, T, tap } from '@/components/ui';
import { SantaCharacter, type SantaMood } from '@/components/SantaCharacter';
import { SantaFarewell } from '@/components/SantaFarewell';
import { SnowFall } from '@/components/SnowFall';
import { FriendlyError, santaTurn, transcribe, type ChatLine, type SantaProfile } from '@/lib/api';
import { buildSession } from '@/lib/pipeline';
import type { Session } from '@/lib/types';
import { grow, useRecorderMeter } from '@/lib/recorderMeter';
import { ensureAiConsent } from '@/lib/consent';
import { countWords } from '@/lib/analysis';
import { preloadSpeech, speakAndWait, stopSpeaking } from '@/lib/voice';
import { useMicHold } from '@/lib/liveCoach';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { colors, CONTEXTS, radius } from '@/lib/theme';

const NATIVE = Platform.OS !== 'web';
const MAX_SEC = 60;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

type Phase = 'hello' | 'talk' | 'bag' | 'logo' | 'profile';
// Lango's own colours, top to bottom.
const SKY: [string, string, string] = ['#F0386A', colors.brand, '#D61F52'];
type Busy = null | 'thinking' | 'speaking' | 'listening' | 'hearing';

let seq = 0;
const keyFor = () => `santa-${Date.now().toString(36)}-${seq++}`;

export default function SantaScreen() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const isFirst = first === '1';
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { t, lang } = useT();
  const { profile, patchProfile, addSession } = useStore();
  const { target, variety } = usePracticeLanguage();
  const reduced = useReducedMotion();

  const [phase, setPhase] = useState<Phase>('hello');
  const [busy, setBusy] = useState<Busy>(null);
  const [history, setHistory] = useState<ChatLine[]>([]);
  const [line, setLine] = useState<{ text: string; key: string } | null>(null);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [learned, setLearned] = useState<SantaProfile | null>(null);
  const live = useRef(true);
  const lock = useRef(false);
  const recorder = useAudioRecorder(PRESET as any);
  const listening = busy === 'listening';
  useMicHold(listening); // the Live Coach stands aside while Santa listens
  // However the screen is left (Skip, back button, browser back), the voice stops and the mic is released.
  const listeningRef = useRef(false);
  useEffect(() => { listeningRef.current = listening; }, [listening]);
  useEffect(() => () => {
    live.current = false;
    stopSpeaking();
    if (listeningRef.current) {
      recorder.stop().catch(() => {});
      if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  }, [recorder]);
  const meter = useRecorderMeter(recorder, listening);
  const seconds = meter.status.seconds;

  const base = { target, lang, variety, name: (profile?.name || '').trim().split(/\s+/)[0], native: profile?.native };
  const leave = () => {
    stopSpeaking();
    if (listening) recorder.stop().catch(() => {});
    if (isFirst || !router.canGoBack()) router.replace({ pathname: '/intro', params: { first: isFirst ? '1' : undefined } });
    else router.back();
  };

  /**
   * Santa says each line in turn, with the line shown as a caption. Every line of the conversation uses his
   * voice on the fast model ("reply"), the first one too: the person has just tapped and is waiting. Only his
   * goodbye from the sleigh, fetched ahead, uses the expressive voice.
   */
  async function sayLines(lines: string[], mood: 'reply' = 'reply') {
    // The next line is fetched while he says this one, so he does not pause between lines.
    if (lines[0]) preloadSpeech(lines[0], target, 'santa', mood);
    for (const [i, text] of lines.entries()) {
      if (!live.current) return;
      if (lines[i + 1]) preloadSpeech(lines[i + 1], target, 'santa', mood);
      const key = keyFor();
      setLine({ text, key });
      setBusy('speaking');
      await speakAndWait(key, text, target, 'santa', () => live.current, mood);
    }
    if (live.current) setBusy(null);
  }

  // The answers as a first session, being coached while he says goodbye (null when there was too little, or it failed).
  const firstSession = useRef<Promise<Session | null> | null>(null);
  // How long the person spoke, added up answer by answer.
  const spoken = useRef(0);
  const spokenN = useRef(0);
  const typedN = useRef(0);
  // What he says over the goodbye scene: that he is putting the answers in his bag, then his goodbye.
  const stage = useRef<{ bag: string; bye: string } | null>(null);
  const [stageLine, setStageLine] = useState<string | null>(null);
  const stageSaid = useRef(false);
  const wantLogo = useRef(false);

  /** Sends the conversation so far; Santa answers, or wraps up. */
  // The turn that failed, so it can be sent again without recording again.
  const [failed, setFailed] = useState<ChatLine[] | null>(null);
  async function turn(next: ChatLine[]) {
    setBusy('thinking');
    setError('');
    setFailed(null);
    try {
      const r = await santaTurn(base, next);
      if (!live.current) return;
      const withSanta = [...next, ...r.lines.map((text) => ({ role: 'coach' as const, text }))];
      setHistory(withSanta);
      if (r.done) {
        // What goes in his bag is really used: the answers are coached like any recording and become the
        // person's first session. It runs while he says goodbye. If it fails, nothing is made up.
        const said = next.filter((m) => m.role === 'me').map((m) => m.text.trim()).filter(Boolean);
        if (countWords(said.join(' ')) >= 20) {
          const goal = r.profile?.goal || 'casual';
          // Typed answers are not speech: all typed is a text session, and a mix has no honest speaking time.
          const allSpoken = typedN.current === 0;
          const source = spokenN.current === 0 ? 'text' : 'voice';
          firstSession.current = buildSession({ transcript: said.join('\n'), context: goal, source, durationSec: allSpoken ? Math.round(spoken.current) || null : null, target, variety })
            // When the AI could not coach it, there is no first session (the on-device check alone is not one).
            .then((x) => (x.aiError ? null : x))
            .catch(() => null);
        }
        // What he says over the goodbye scene is fetched now, while he says his last line.
        stage.current = { bag: r.bag || '', bye: r.bye || '' };
        if (r.bag) preloadSpeech(r.bag, target, 'santa', 'reply');
        if (r.bye) preloadSpeech(r.bye, target, 'santa', 'farewell');
      }
      await sayLines(r.lines);
      if (r.done && live.current) {
        setLearned(r.profile);
        setPhase('bag');
      }
    } catch (e) {
      if (!live.current) return;
      setBusy(null);
      setFailed(next);
      setError(e instanceof FriendlyError ? e.message : t('Santa lost his train of thought. Please try again.'));
    }
  }

  async function begin() {
    if (lock.current) return;
    lock.current = true;
    try {
      // Nothing the person says goes to the AI before they agree.
      if (!(await ensureAiConsent(profile, patchProfile))) return;
      tap('medium');
      setPhase('talk');
      await turn([]);
    } finally {
      lock.current = false;
    }
  }

  async function answer(text: string) {
    const said = text.trim();
    if (!said) return;
    setHeard(said);
    setTyping(false);
    setDraft('');
    await turn([...history, { role: 'me', text: said }]);
  }

  async function listen() {
    if (lock.current || busy) return;
    lock.current = true;
    setError('');
    stopSpeaking();
    meter.reset();
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setError(t('Santa needs the microphone to hear you. You can also type instead.')); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!live.current) return; // the screen was left while the microphone was being opened
      recorder.record();
      setBusy('listening');
      tap('medium');
    } catch {
      setError(t('Could not start the microphone. You can type instead.'));
    } finally {
      lock.current = false;
    }
  }

  async function done() {
    if (lock.current) return;
    lock.current = true;
    const duration = Math.max(meter.durationMs(), meter.longestMs()) / 1000;
    try {
      await recorder.stop();
      if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = recorder.uri;
      if (!uri || duration < 1) { setBusy(null); setError(t('That was very short. Hold on a moment longer next time.')); return; }
      setBusy('hearing');
      const res = await transcribe(uri, target, true);
      if (!live.current) return;
      if (countWords(res.text) < 1) { setBusy(null); setError(t('We could not hear enough speech. Try again a little closer to the mic.')); return; }
      spoken.current += res.duration ?? duration;
      spokenN.current += 1;
      lock.current = false;
      await answer(res.text);
    } catch (e) {
      setBusy(null);
      setError(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      lock.current = false;
    }
  }

  // Leaving the app while he listens closes the microphone. That take is thrown away: nothing is sent, and he
  // does not answer to an empty room. The person taps the microphone again when they are back.
  useEffect(() => {
    if (!listening) return;
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'active' || lock.current) return;
      lock.current = true;
      try {
        await recorder.stop().catch(() => {});
        if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
        if (live.current) { setBusy(null); setError(t('The microphone was turned off while you were away. Tap it to go on.')); }
      } finally { lock.current = false; }
    });
    return () => sub.remove();
  }, [listening, recorder, t]);

  // An answer has no fixed limit in the conversation, but a minute is plenty; it then ends by itself.
  useEffect(() => {
    // done() is async: it stops the recorder first and only then updates state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (listening && seconds >= MAX_SEC) done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, listening]);

  // Once his things are packed and he has flown, save what he learned, then move on.
  // The cards that fly into his bag are the person's own answers, shown on their own screen only.
  const answers = useMemo(() => history.filter((m) => m.role === 'me').map((m) => m.text), [history]);
  const [saved, setSaved] = useState<string[]>([]);
  async function save() {
    const steps: string[] = [];
    if (learned) {
      patchProfile({
        santa: { at: Date.now(), goals: learned.goals, challenges: learned.challenges, noticed: learned.noticed, focus: learned.focus, ...(learned.level ? { level: learned.level } : null) },
        ...(learned.goal ? { goal: learned.goal } : null),
      });
      steps.push(t('Saved what Santa learned about you'));
      if (learned.level?.cefr) steps.push(t('Your starting level: {level} (a first impression, not an exam)', { level: learned.level.cefr }));
      if (learned.goal) steps.push(t('Your focus: {goal}', { goal: t(CONTEXTS.find((c) => c.key === learned.goal)?.label || 'Casual') }));
    }
    const show = async (list: string[]) => {
      for (const x of list) {
        await new Promise((r) => setTimeout(r, reduced ? 150 : 650));
        if (!live.current) return;
        setSaved((v) => [...v, x]);
      }
    };
    // What he learned is shown first, so the screen is never empty while the answers are being coached.
    await show(steps);
    // The answers from his bag, coached: the first session. Waited for briefly; never invented.
    let session: Session | null = null;
    if (firstSession.current) session = await Promise.race([firstSession.current, new Promise<null>((r) => setTimeout(() => r(null), 12000))]);
    if (!live.current) return;
    if (session) await addSession(session);
    await show([t(session ? 'Your answers became your first session' : 'Your first session is ready to record')]);
    await new Promise((r) => setTimeout(r, reduced ? 200 : 900));
    if (live.current) router.replace({ pathname: '/intro', params: { first: isFirst ? '1' : undefined } });
  }

  // Stable callbacks, so a re-render during the flight or the logo never restarts those animations.
  const toLogo = useCallback(() => setPhase((p) => (p === 'bag' ? 'logo' : p)), []);
  // He speaks over the goodbye scene: at his bag, then as the sleigh lifts. Said once, and never after Skip.
  const stageOff = useRef(false);
  const stageBegun = useRef(false);
  const logoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (logoTimer.current) clearTimeout(logoTimer.current); }, []);
  useEffect(() => {
    if (phase !== 'bag' || stageBegun.current) return;
    stageBegun.current = true;
    const alive = () => live.current && !stageOff.current;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const say = async (text: string, mood: 'reply' | 'farewell') => {
      if (!alive() || !text) return;
      setStageLine(text);
      try { await speakAndWait(keyFor(), text, target, 'santa', alive, mood); } catch {}
    };
    (async () => {
      const t0 = Date.now();
      await wait(reduced ? 300 : 1600); // he has laughed and is walking to his bag
      await say(stage.current?.bag || '', 'reply');
      const left = (reduced ? 0 : 7800) - (Date.now() - t0); // the sleigh lifts 8 s into the scene
      if (left > 0) await wait(left);
      await say(stage.current?.bye || '', 'farewell');
      if (!alive()) return;
      stageSaid.current = true; // his goodbye stays on screen until the scene ends
      if (wantLogo.current) toLogo();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // If the app is left during the goodbye, he stops talking and the scene moves on.
  useEffect(() => {
    if (phase !== 'bag') return;
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') { stageOff.current = true; stopSpeaking(); } });
    return () => sub.remove();
  }, [phase]);
  // The scene can end a moment before he has finished speaking: the logo waits for him, but only briefly.
  const afterScene = useCallback(() => {
    if (stageSaid.current || stageOff.current) return toLogo();
    wantLogo.current = true;
    logoTimer.current = setTimeout(() => { if (live.current) { stageOff.current = true; stopSpeaking(); toLogo(); } }, 2500);
  }, [toLogo]);
  const skipScene = useCallback(() => { stageOff.current = true; stopSpeaking(); toLogo(); }, [toLogo]);
  // The real size of the screen area (inside the phone frame on a computer, not the browser window).
  const [box, setBox] = useState({ w: width, h: height });
  const onBox = useCallback((e: LayoutChangeEvent) => { const { width: w, height: h } = e.nativeEvent.layout; setBox((b) => (b.w === w && b.h === h ? b : { w, h })); }, []);
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  const onShown = useCallback(() => { setPhase('profile'); saveRef.current(); }, []);

  const mood: SantaMood = phase === 'hello' ? 'happy' : busy === 'speaking' ? 'speaking' : busy === 'listening' ? 'listening' : busy === 'thinking' || busy === 'hearing' ? 'thinking' : 'idle';
  const santaSize = Math.min(width * 0.62, height * 0.34, 260);

  if (phase === 'bag') {
    return (
      <View style={{ flex: 1 }}>
        <SantaFarewell answers={answers} reduced={reduced} onDone={afterScene} onSkip={skipScene} />
        {stageLine ? (
          <View pointerEvents="none" style={[styles.stage, { top: insets.top + 62 }]} accessibilityLiveRegion="polite">
            <T w="semibold" size={16} color={colors.ink} style={{ textAlign: 'center', lineHeight: 22 }} content>{stageLine}</T>
          </View>
        ) : null}
      </View>
    );
  }
  if (phase === 'logo' || phase === 'profile') {
    return <LogoReveal reduced={reduced} saved={saved} onShown={onShown} name={base.name} hasProfile={!!learned} />;
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <LinearGradient colors={SKY} style={{ flex: 1 }} onLayout={onBox}>
        <SnowFall w={box.w} h={box.h} reduced={reduced} />
        <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
          <T w="semibold" size={14} color="rgba(255,255,255,0.8)">{t('Meet Santa')}</T>
          <Pressable onPress={() => { tap(); leave(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
            <T w="semibold" size={14} color={colors.white}>{t('Skip')}</T>
            <Ionicons name="play-skip-forward" size={14} color={colors.white} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={{ alignItems: 'center', marginTop: 4 }}>
            {/* A soft light behind him, so his red suit stands out on Lango's red. */}
            <View style={[styles.halo, { width: santaSize * 1.16, height: santaSize * 1.16, borderRadius: santaSize * 0.58, top: santaSize * 0.02 }]} />
            <View style={[styles.disc, { width: santaSize, height: santaSize, borderRadius: santaSize / 2, top: santaSize * 0.1 }]} />
            {listening ? <Animated.View style={[styles.listenRing, { width: santaSize, height: santaSize, borderRadius: santaSize / 2, transform: [{ scale: grow(meter.level, 0.18) }] }]} /> : null}
            <SantaCharacter mood={mood} line={line?.text} lineKey={line?.key} size={santaSize} reduced={reduced} waving={phase === 'hello'} />
          </View>

          <View style={styles.bubble} accessibilityLiveRegion="polite">
            {phase === 'hello' ? (
              <>
                <T w="bold" size={20} color={colors.ink}>{t('Hey, I am Santa.')}</T>
                <T size={15} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('A quick chat before you start. I ask, you answer.')}</T>
              </>
            ) : busy === 'thinking' && !line ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ActivityIndicator color={colors.brand} />
                <T size={15} color={colors.inkSoft}>{t('Santa is getting ready...')}</T>
              </View>
            ) : (
              <T size={16} style={{ lineHeight: 24 }} content>{line?.text || ''}</T>
            )}
          </View>

          {heard && phase === 'talk' ? (
            <View style={styles.me}>
              <T w="semibold" size={11} color="rgba(255,255,255,0.7)">{t('YOU SAID')}</T>
              <T size={14} color={colors.white} content numberOfLines={3}>{heard}</T>
            </View>
          ) : null}

          {error ? <T size={13} color="#FFD3DC" style={{ textAlign: 'center', marginTop: 12 }}>{error}</T> : null}
          {failed && !busy ? (
            <Pressable onPress={() => turn(failed)} style={styles.retry} accessibilityRole="button" accessibilityLabel={t('Try again')}>
              <Ionicons name="refresh" size={16} color={colors.white} />
              <T w="semibold" size={14} color={colors.white}>{t('Try again')}</T>
            </Pressable>
          ) : null}

          <View style={{ marginTop: 18, alignItems: 'center' }}>
            {phase === 'hello' ? (
              <>
                <Pressable onPress={begin} style={({ pressed }) => [styles.big, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Talk with Santa')}>
                  <Ionicons name="mic" size={22} color={colors.brand} />
                  <T w="semibold" size={17} color={colors.brand}>{t('Talk with Santa')}</T>
                </Pressable>
                <T size={12} color="rgba(255,255,255,0.9)" style={{ textAlign: 'center', marginTop: 10, maxWidth: 340 }}>
                  {t('Santa uses the AI coach to understand you. He does not create a voiceprint, and you can skip any time.')}
                </T>
              </>
            ) : typing ? (
              <View style={styles.typeRow}>
                <TextInput value={draft} onChangeText={setDraft} placeholder={t('Type your answer')} placeholderTextColor={colors.inkFaint} style={styles.input} autoFocus multiline maxLength={500} />
                <Pressable onPress={() => { typedN.current += 1; answer(draft); }} disabled={!draft.trim() || !!busy} style={[styles.send, { opacity: draft.trim() && !busy ? 1 : 0.5 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
                  <Ionicons name="arrow-up" size={20} color={colors.brand} />
                </Pressable>
              </View>
            ) : (
              <>
                <Pressable
                  onPress={() => (listening ? done() : listen())}
                  disabled={!listening && !!busy}
                  style={({ pressed }) => [styles.mic, listening && styles.micOn, { opacity: !listening && busy ? 0.45 : pressed ? 0.9 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t(listening ? 'Done talking' : 'Answer Santa')}
                >
                  <Ionicons name={listening ? 'stop' : 'mic'} size={30} color={listening ? colors.white : colors.brand} />
                </Pressable>
                <T w="semibold" size={14} color={colors.white} style={{ marginTop: 8 }}>
                  {t(listening ? 'Santa is listening. Tap when you are done.' : busy === 'hearing' ? 'Santa is listening back...' : busy === 'thinking' ? 'Santa is thinking...' : busy === 'speaking' ? 'Santa is talking...' : 'Tap to answer Santa')}
                </T>
              </>
            )}
            {phase === 'talk' && !listening ? (
              <Pressable onPress={() => setTyping((v) => !v)} hitSlop={8} style={{ marginTop: 12 }} accessibilityRole="button">
                <T w="semibold" size={13} color="rgba(255,255,255,0.8)" style={{ textDecorationLine: 'underline' }}>{t(typing ? 'Speak instead' : 'Type instead')}</T>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </LinearGradient>
    </KeyboardAvoidingView>
  );
}

/** The Lango logo appears, then the profile is saved, step by real step. */
function LogoReveal({ reduced, saved, onShown, name, hasProfile }: { reduced: boolean; saved: string[]; onShown: () => void; name: string; hasProfile: boolean }) {
  const { t } = useT();
  const [v] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const [ring] = useState(() => new Animated.Value(0));
  const shown = useRef(false);
  useEffect(() => {
    const end = () => { if (!shown.current) { shown.current = true; onShown(); } };
    if (reduced) { end(); return; }
    Animated.parallel([
      Animated.spring(v, { toValue: 1, friction: 6, tension: 60, useNativeDriver: NATIVE }),
      Animated.timing(ring, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }),
    ]).start(end);
  }, [v, ring, reduced, onShown]);
  return (
    <LinearGradient colors={['#F0386A', colors.brand, '#B8327A']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[styles.logoRing, { opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2] }) }] }]} />
        <Animated.View style={{ opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
          <Logo size={110} />
        </Animated.View>
      </View>
      <Animated.View style={{ opacity: v, alignItems: 'center' }}>
        <T w="extrabold" size={36} color={colors.white} style={{ marginTop: 18 }}>Lango</T>
        <T size={15} color="rgba(255,255,255,0.9)" style={{ marginTop: 4, textAlign: 'center' }}>
          {hasProfile ? (name ? t('Preparing your communication profile, {name}...', { name }) : t('Preparing your communication profile...')) : t('Getting things ready...')}
        </T>
      </Animated.View>
      <View style={{ marginTop: 26, gap: 10, minHeight: 140, alignSelf: 'stretch', maxWidth: 360, marginHorizontal: 'auto', width: '100%' }} accessibilityLiveRegion="polite">
        {saved.map((s) => (
          <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="checkmark-circle" size={20} color={colors.white} />
            <T w="medium" size={14} color={colors.white} style={{ flex: 1 }}>{s}</T>
          </View>
        ))}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 6, width: '100%', maxWidth: 640, alignSelf: 'center' },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, minHeight: 40 },
  page: { paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1 },
  listenRing: { position: 'absolute', top: '10%', backgroundColor: 'rgba(255,255,255,0.45)' },
  halo: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.16)' },
  disc: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.92)' },
  stage: { position: 'absolute', left: 20, right: 20, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 12 },
  bubble: { marginTop: 14, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, minHeight: 72, justifyContent: 'center' },
  me: { marginTop: 10, alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: 'rgba(122,15,46,0.35)', borderRadius: radius.md, padding: 12 },
  big: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 28, paddingVertical: 16, minHeight: 56 },
  mic: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.45)' },
  micOn: { backgroundColor: colors.ink, borderColor: colors.white },
  typeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: 'stretch' },
  input: { flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 10, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  logoRing: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 3, borderColor: 'rgba(255,255,255,0.8)' },
});
