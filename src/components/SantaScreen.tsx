// Meeting Santa: the first conversation, in its first and simplest form (the owner chose this version on
// 22 December 2026 over the later 3D ones): a drawn Santa, a short voice conversation where the person taps
// the microphone to answer and taps again when done, or types instead.
// Every line he says comes from the live coach (api/agent.js, step "santa"), so he reacts to what was really
// said and remembers the conversation. His voice is the Santa voice of the server (or the device's own voice
// when that cannot be reached), and his mouth follows it.
// When he is done, he puts what he learned in his bag, boards his sleigh and flies off; the Lango logo
// appears, his notes are saved to the profile, and the introduction follows.
// Skip is visible during the conversation. Skipping saves nothing: no profile is made up, and he can be met later from Profile.
// The route (src/app/santa.tsx) loads this file only when it opens.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Logo, T, tap } from '@/components/ui';
import { Bag, Reindeer, SantaCharacter, Sleigh, type SantaMood } from '@/components/SantaCharacter';
import { FriendlyError, santaTurn, transcribe, type ChatLine, type SantaProfile } from '@/lib/api';
import { grow, useRecorderMeter } from '@/lib/recorderMeter';
import { ensureAiConsent } from '@/lib/consent';
import { countWords } from '@/lib/analysis';
import { preloadSpeech, speakAndWait, stopSpeaking } from '@/lib/voice';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { colors, CONTEXTS, radius } from '@/lib/theme';

const NATIVE = Platform.OS !== 'web';
const MAX_SEC = 60;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

type Phase = 'hello' | 'talk' | 'bag' | 'fly' | 'logo' | 'profile';
type Busy = null | 'thinking' | 'speaking' | 'listening' | 'hearing';

// Small words that say little about a person; the bag collects the rest.
const COMMON = new Set('the a an and or but so to of in on at for with my me i im i\'m you your it is was are be am have has had do did not just like really very that this what when where how about um uh yeah okay ok well also because want think know would could some more much'.split(' '));
function keyWords(lines: string[], extra: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of extra) { const k = x.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(x); } }
  for (const l of lines) {
    for (const w of l.split(/[^\p{L}\p{N}']+/u)) {
      const k = w.toLowerCase();
      if (k.length < 4 || COMMON.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(w);
    }
  }
  return out.slice(0, 7);
}

let seq = 0;
const keyFor = () => `santa-${Date.now().toString(36)}-${seq++}`;

export default function SantaScreen() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const isFirst = first === '1';
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { t, lang } = useT();
  const { profile, patchProfile } = useStore();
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
   * Santa says each line in turn, with the line shown as a caption. His welcome uses the expressive voice; his
   * answers use the same voice on the fast model ("reply"), because the person is waiting for them.
   */
  async function sayLines(lines: string[], mood: 'welcome' | 'reply') {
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
      await sayLines(r.lines, next.length === 0 ? 'welcome' : 'reply');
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
  const myLines = useMemo(() => history.filter((m) => m.role === 'me').map((m) => m.text), [history]);
  const words = useMemo(() => keyWords(myLines, [...(learned?.goals || []), ...(learned?.challenges || [])].slice(0, 3)), [myLines, learned]);
  const [saved, setSaved] = useState<string[]>([]);
  async function save() {
    const steps: string[] = [];
    if (learned) {
      patchProfile({
        santa: { at: Date.now(), goals: learned.goals, challenges: learned.challenges, noticed: learned.noticed, focus: learned.focus, ...(learned.level ? { level: learned.level } : null) },
        ...(learned.goal ? { goal: learned.goal } : null),
      });
      steps.push(t('Saved what Santa learned about you'));
      if (learned.goal) steps.push(t('Your focus: {goal}', { goal: t(CONTEXTS.find((c) => c.key === learned.goal)?.label || 'Casual') }));
    }
    steps.push(t('Your first session is ready to record'));
    for (const s of steps) {
      await new Promise((r) => setTimeout(r, reduced ? 150 : 650));
      if (!live.current) return;
      setSaved((x) => [...x, s]);
    }
    await new Promise((r) => setTimeout(r, reduced ? 200 : 900));
    if (live.current) router.replace({ pathname: '/intro', params: { first: isFirst ? '1' : undefined } });
  }

  // Stable callbacks, so a re-render during the flight or the logo never restarts those animations.
  const toLogo = useCallback(() => setPhase('logo'), []);
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  const onShown = useCallback(() => { setPhase('profile'); saveRef.current(); }, []);

  const mood: SantaMood = phase === 'hello' ? 'happy' : busy === 'speaking' ? 'speaking' : busy === 'listening' ? 'listening' : busy === 'thinking' || busy === 'hearing' ? 'thinking' : 'idle';
  const santaSize = Math.min(width * 0.62, height * 0.34, 260);

  if (phase === 'bag' || phase === 'fly') {
    return <Goodbye words={words} size={santaSize} reduced={reduced} onFlown={toLogo} phase={phase} setPhase={setPhase} />;
  }
  if (phase === 'logo' || phase === 'profile') {
    return <LogoReveal reduced={reduced} saved={saved} onShown={onShown} name={base.name} hasProfile={!!learned} />;
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <LinearGradient colors={['#0F1633', '#1D2B5C', '#2C3E78']} style={{ flex: 1 }}>
        <Snow reduced={reduced} />
        <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
          <T w="semibold" size={14} color="rgba(255,255,255,0.8)">{t('Meet Santa')}</T>
          <Pressable onPress={() => { tap(); leave(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
            <T w="semibold" size={14} color={colors.white}>{t('Skip')}</T>
            <Ionicons name="play-skip-forward" size={14} color={colors.white} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={{ alignItems: 'center', marginTop: 4 }}>
            {listening ? <Animated.View style={[styles.listenRing, { width: santaSize, height: santaSize, borderRadius: santaSize / 2, transform: [{ scale: grow(meter.level, 0.18) }] }]} /> : null}
            <SantaCharacter mood={mood} line={line?.text} lineKey={line?.key} size={santaSize} reduced={reduced} waving={phase === 'hello'} />
          </View>

          <View style={styles.bubble} accessibilityLiveRegion="polite">
            {phase === 'hello' ? (
              <>
                <T w="bold" size={20} color={colors.ink}>{t('Hey, I am Santa.')}</T>
                <T size={15} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('Before you start, I would love to hear how you talk. It is a short voice conversation: I ask, you answer.')}</T>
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
                  <Ionicons name="mic" size={22} color={colors.white} />
                  <T w="semibold" size={17} color={colors.white}>{t('Talk with Santa')}</T>
                </Pressable>
                <T size={12} color="rgba(255,255,255,0.75)" style={{ textAlign: 'center', marginTop: 10, maxWidth: 340 }}>
                  {t('Santa uses the AI coach to understand you. He does not create a voiceprint, and you can skip any time.')}
                </T>
              </>
            ) : typing ? (
              <View style={styles.typeRow}>
                <TextInput value={draft} onChangeText={setDraft} placeholder={t('Type your answer')} placeholderTextColor={colors.inkFaint} style={styles.input} autoFocus multiline maxLength={500} />
                <Pressable onPress={() => answer(draft)} disabled={!draft.trim() || !!busy} style={[styles.send, { opacity: draft.trim() && !busy ? 1 : 0.5 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
                  <Ionicons name="arrow-up" size={20} color={colors.white} />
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
                  <Ionicons name={listening ? 'stop' : 'mic'} size={30} color={colors.white} />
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

/** A few slow snowflakes. None with reduced motion. */
function Snow({ reduced }: { reduced: boolean }) {
  const [fall] = useState(() => new Animated.Value(0));
  const { width, height } = useWindowDimensions();
  const flakes = useMemo(() => Array.from({ length: 18 }, (_, i) => ({ x: ((i * 53) % 100) / 100, y: ((i * 37) % 100) / 100, r: 2 + (i % 3) })), []);
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(fall, { toValue: 1, duration: 12000, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [fall, reduced]);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.1, height * 0.1] }) }] }]}>
      {flakes.map((f, i) => <View key={i} style={{ position: 'absolute', left: f.x * width, top: f.y * height, width: f.r * 2, height: f.r * 2, borderRadius: f.r, backgroundColor: 'rgba(255,255,255,0.55)' }} />)}
    </Animated.View>
  );
}

/** His words go in the bag, Santa boards the sleigh, and the reindeer pull it off the screen. */
function Goodbye({ words, size, reduced, onFlown, phase, setPhase }: { words: string[]; size: number; reduced: boolean; onFlown: () => void; phase: Phase; setPhase: (p: Phase) => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [pack] = useState(() => new Animated.Value(0));
  const [fly] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (phase !== 'bag') return;
    const d = reduced ? 0 : 1;
    Animated.sequence([
      Animated.delay(700 * d),
      Animated.timing(pack, { toValue: 1, duration: 1500 * d, easing: Easing.in(Easing.cubic), useNativeDriver: NATIVE }),
      Animated.delay(300 * d),
    ]).start(({ finished }) => { if (finished) setPhase('fly'); });
  }, [phase, pack, reduced, setPhase]);
  useEffect(() => {
    if (phase !== 'fly') return;
    Animated.timing(fly, { toValue: 1, duration: reduced ? 400 : 2600, easing: Easing.in(Easing.quad), useNativeDriver: NATIVE }).start(({ finished }) => { if (finished) onFlown(); });
  }, [phase, fly, reduced, onFlown]);

  const bagSize = size * 0.42;
  const group = reduced
    ? { opacity: fly.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : {
        transform: [
          { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [0, width + size] }) },
          { translateY: fly.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, -20, -height * 0.55] }) },
          { rotate: fly.interpolate({ inputRange: [0, 0.3, 1], outputRange: ['0deg', '-6deg', '-14deg'] }) },
        ],
      };
  return (
    <LinearGradient colors={['#0F1633', '#1D2B5C', '#2C3E78']} style={{ flex: 1 }}>
      <Snow reduced={reduced} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top }}>
        <T w="semibold" size={16} color={colors.white} style={{ position: 'absolute', top: insets.top + 24, textAlign: 'center', paddingHorizontal: 24 }} accessibilityLiveRegion="polite">
          {t(phase === 'bag' ? 'Santa is putting what he learned into his bag...' : 'Off he goes!')}
        </T>
        <Animated.View style={[{ alignItems: 'center' }, group]}>
          {phase === 'fly' ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', position: 'absolute', right: size * 0.9, bottom: size * 0.05 }}>
              <Reindeer width={size * 0.36} />
              <Reindeer width={size * 0.36} lead />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <SantaCharacter mood="happy" size={size * 0.8} reduced={reduced} waving={phase === 'fly'} />
            <View style={{ marginLeft: -size * 0.1, marginBottom: size * 0.05 }}><Bag size={bagSize} /></View>
          </View>
          {phase === 'fly' ? <View style={{ marginTop: -size * 0.22 }}><Sleigh width={size * 1.1} /></View> : null}
        </Animated.View>
        {phase === 'bag' ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            {words.map((w, i) => {
              const angle = (i / Math.max(1, words.length)) * Math.PI * 2;
              // Keep every word on screen, even on a 320 px phone.
              const r = Math.min(size * 0.85, width / 2 - 85);
              const dx = Math.cos(angle) * r;
              const dy = Math.sin(angle) * r * 0.6 - size * 0.2;
              const bx = size * 0.3;
              const by = size * 0.25;
              return (
                <Animated.View
                  key={w + i}
                  style={[styles.word, {
                    opacity: pack.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 0.8, 0] }),
                    transform: [
                      { translateX: pack.interpolate({ inputRange: [0, 1], outputRange: [dx, bx] }) },
                      { translateY: pack.interpolate({ inputRange: [0, 1], outputRange: [dy, by] }) },
                      { scale: pack.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }) },
                    ],
                  }]}
                >
                  <T w="semibold" size={13} color={colors.ink} content numberOfLines={1}>{w}</T>
                </Animated.View>
              );
            })}
          </View>
        ) : null}
      </View>
    </LinearGradient>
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
      <View style={{ marginTop: 26, gap: 10, minHeight: 90, alignSelf: 'stretch', maxWidth: 360, marginHorizontal: 'auto', width: '100%' }} accessibilityLiveRegion="polite">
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
  listenRing: { position: 'absolute', top: '10%', backgroundColor: 'rgba(106,125,235,0.28)' },
  bubble: { marginTop: 14, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, minHeight: 72, justifyContent: 'center' },
  me: { marginTop: 10, alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.md, padding: 12 },
  big: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 28, paddingVertical: 16, minHeight: 56 },
  mic: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.25)' },
  micOn: { backgroundColor: colors.ink, borderColor: colors.brand },
  typeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: 'stretch' },
  input: { flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 10, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  word: { position: 'absolute', backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, maxWidth: 160 },
  logoRing: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 3, borderColor: 'rgba(255,255,255,0.8)' },
});
