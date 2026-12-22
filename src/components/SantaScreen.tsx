// Meeting Santa: the first conversation. Santa introduces Lango, listens, and asks specific questions
// about the person's own life. It works like a call: one tap starts it, and from then on the microphone
// opens by itself each time Santa has finished speaking and closes when the person stops talking. The
// microphone is never open without being shown on screen, and it is off while Santa talks, while the app
// is in the background, and after "Turn the microphone off". Every line he says comes from the live coach (api/agent.js, step "santa"), so he reacts
// to what was really said and remembers the conversation. His voice is the app's coach voice (or the
// device's own voice when that cannot be reached), and his mouth follows it.
// When he is done, he puts what he learned in his bag, boards his sleigh and flies off; the Lango logo
// appears, his notes are saved to the profile, and the three-step introduction follows.
// Skip is always visible. Skipping saves nothing: no profile is made up, and he can be met later from Profile.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import Svg, { Path } from 'react-native-svg';
import { T, tap } from '@/components/ui';
import { SantaCharacter, type SantaMood } from '@/components/SantaCharacter';
import { KIND, SantaFarewell, type Insight } from '@/components/SantaFarewell';
import { Santa3D, SANTA_3D, type Santa3DNote, type SantaTurner } from '@/components/Santa3D';
import { FriendlyError, santaTurn, transcribe, type ChatLine, type SantaProfile } from '@/lib/api';
import { grow, levelOf, useRecorderMeter } from '@/lib/recorderMeter';
import { ensureAiConsent } from '@/lib/consent';
import { countWords } from '@/lib/analysis';
import { preloadSpeech, setSpeechVolume, speakAndWait, speechClock, stopSpeaking } from '@/lib/voice';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { colors, CONTEXTS, radius } from '@/lib/theme';

const NATIVE = Platform.OS !== 'web';
const MAX_SEC = 60;
// The call: how long a pause ends an answer, and how long Santa waits for a first word.
const QUIET_MS = 1400;
const WAIT_MS = 20000;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

type Phase = 'hello' | 'talk' | 'bag' | 'logo' | 'profile';
type Busy = null | 'thinking' | 'speaking' | 'listening' | 'hearing';

/** A horizontal drag on Santa's place turns him. Santa3D hands over the function that turns him once he exists. */
function makeDrag() {
  let turn: ((dx: number) => void) | null = null;
  const turner: SantaTurner = { set: (fn) => { turn = fn; } };
  let last = 0;
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { last = 0; },
    onPanResponderMove: (_, g) => { turn?.(g.dx - last); last = g.dx; },
  });
  return { turner, pan };
}

// Santa's last words, called from the sleigh. The owner's exact line, always in English: it is his signature.
const FINALE = ['Merry Christmas!', 'Enjoy your journey with Lango AI!', 'Welcome aboard!', 'Ho! Ho! Hooo!'];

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
  const [laughing, setLaughing] = useState(false);
  // Seconds and words of the answers given by voice, for a measured speaking pace.
  const spoken = useRef({ sec: 0, words: 0 });
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  // The call is hands-free until the microphone is refused or turned off; then each answer needs a tap.
  const [handsFree, setHandsFree] = useState(true);
  const auto = useRef({ on: true, typing: false });
  useEffect(() => { auto.current = { on: handsFree, typing }; }, [handsFree, typing]);
  // The line whose voice has finished (its words are then shown in full).
  const [saidKey, setSaidKey] = useState('');
  const [draft, setDraft] = useState('');
  const [learned, setLearned] = useState<SantaProfile | null>(null);
  const live = useRef(true);
  const lock = useRef(false);
  const recorder = useAudioRecorder(PRESET as any);
  const listening = busy === 'listening';
  // However the screen is left (Skip, back button, browser back), the voice stops and the mic is released.
  // True from the moment the microphone is being opened until it is closed; `thrown` marks a take that
  // was thrown away (microphone turned off) so it is never sent.
  const micOpen = useRef(false);
  const thrown = useRef(false);
  const openedAt = useRef(0);
  useEffect(() => () => {
    live.current = false;
    stopSpeaking();
    if (micOpen.current) {
      micOpen.current = false;
      recorder.stop().catch(() => {});
      if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  }, [recorder]);
  const meter = useRecorderMeter(recorder, listening);
  const seconds = meter.status.seconds;

  const base = { target, lang, variety, name: (profile?.name || '').trim().split(/\s+/)[0], native: profile?.native };
  const leave = () => {
    stopSpeaking();
    live.current = false;
    if (micOpen.current) { micOpen.current = false; recorder.stop().catch(() => {}); }
    if (isFirst || !router.canGoBack()) router.replace({ pathname: '/intro', params: { first: isFirst ? '1' : undefined } });
    else router.back();
  };

  /** Santa says each line in turn, with the line shown as a caption. The mood shapes how he performs it. */
  async function sayLines(lines: string[], mood: 'welcome' | 'reply') {
    // His voice is performed line by line, which takes a few seconds each: fetch ahead, so he
    // does not pause between lines.
    // Two lines ahead is enough for that, and nothing is fetched for lines a Skip would throw away.
    lines.slice(0, 2).forEach((text) => preloadSpeech(text, target, 'santa', mood));
    for (const [i, text] of lines.entries()) {
      if (lines[i + 2]) preloadSpeech(lines[i + 2], target, 'santa', mood);
      if (!live.current) return;
      const key = keyFor();
      setLine({ text, key });
      setBusy('speaking');
      setLaughing(/\bho[!,.]?\s+ho/i.test(text));
      await speakAndWait(key, text, target, 'santa', () => live.current, mood);
      if (live.current) setSaidKey(key);
    }
    if (live.current) { setBusy(null); setLaughing(false); }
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
      // What he will say while he packs is fetched now, so he does not fall silent when the scene starts.
      if (r.done) { bagLines.current = r.bag || []; bagLines.current.slice(0, 2).forEach((text) => preloadSpeech(text, target, 'santa', 'talk')); }
      // His welcome is performed by the expressive voice. His answers come while the person waits, so they use
      // the same voice on the fast model ("reply"): the call must not have long silences.
      await sayLines(r.lines, next.length === 0 ? 'welcome' : 'reply');
      if (r.done && live.current) {
        setLearned(r.profile);
        setPhase('bag');
      } else if (live.current && auto.current.on && !auto.current.typing) {
        // Like a call: he has finished, so the microphone opens for the answer (it is shown on screen).
        listenRef.current(true);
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
    let handed = false;
    try {
      // Nothing the person says goes to the AI before they agree.
      if (!(await ensureAiConsent(profile, patchProfile))) return;
      // Ask for the microphone now, on this tap, so the call can open it later without another question.
      const perm = await requestRecordingPermissionsAsync().catch(() => ({ granted: false }));
      if (!perm.granted) { setHandsFree(false); auto.current.on = false; setError(t('Santa needs the microphone to hear you. You can also type instead.')); }
      tap('medium');
      setPhase('talk');
      lock.current = false; handed = true; // the call opens the microphone itself once he has spoken, and takes the lock for it
      await turn([]);
    } finally {
      if (!handed) lock.current = false;
    }
  }

  async function answer(text: string) {
    const said = text.trim();
    if (!said) return;
    misses.current = 0;
    setHeard(said);
    setTyping(false);
    setDraft('');
    await turn([...history, { role: 'me', text: said }]);
  }

  async function listen(fromCall = false) {
    if (lock.current || (busy && !fromCall) || !live.current) return;
    // The call never opens the microphone while the app is not in front: then the next answer needs a tap.
    if (fromCall && AppState.currentState !== 'active') { setHandsFree(false); auto.current.on = false; setBusy(null); return; }
    if (!fromCall && !handsFree) setHandsFree(true); // a tap on the microphone turns the call back on
    if (!fromCall) misses.current = 0;
    capped.current = false;
    lock.current = true;
    setError('');
    stopSpeaking();
    meter.reset();
    // The screen was left, or the app went to the background, while the microphone was being opened.
    const gone = () => !live.current || (fromCall && AppState.currentState !== 'active');
    const close = async () => { micOpen.current = false; try { await recorder.stop(); } catch {} if (live.current) { setHandsFree(false); auto.current.on = false; setBusy(null); } };
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setHandsFree(false); auto.current.on = false; setBusy(null); setError(t('Santa needs the microphone to hear you. You can also type instead.')); return; }
      if (gone()) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (gone()) return;
      micOpen.current = true; thrown.current = false; openedAt.current = Date.now();
      await recorder.prepareToRecordAsync();
      if (gone()) { await close(); return; }
      recorder.record();
      if (gone()) { await close(); return; }
      setBusy('listening');
      tap('medium');
    } catch {
      micOpen.current = false;
      if (live.current) { setBusy(null); setError(t('Could not start the microphone. You can type instead.')); }
    } finally {
      lock.current = false;
    }
  }

  // In the call, a take with nothing in it does not end the call: the microphone opens again by itself
  // (twice at most in a row, so a silent room cannot loop for ever).
  const misses = useRef(0);
  // A take that ran to the time limit (a noisy room) is never followed by another one without a tap.
  const capped = useRef(false);
  async function done(atLimit = false) {
    if (lock.current || thrown.current || !micOpen.current) return;
    lock.current = true;
    if (atLimit) capped.current = true;
    let again = false, handed = false;
    const missed = (msg: string) => {
      if (auto.current.on && !auto.current.typing && misses.current < 2 && !capped.current) { misses.current++; again = true; setBusy(null); return; }
      setBusy(null); setError(msg);
    };
    const duration = Math.max(meter.durationMs(), meter.longestMs()) / 1000;
    try {
      await recorder.stop();
      micOpen.current = false;
      if (thrown.current || !live.current) return; // the microphone was turned off meanwhile: nothing is sent
      if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = recorder.uri;
      if (!uri || duration < 1) { missed(t('That was very short. Hold on a moment longer next time.')); return; }
      setBusy('hearing');
      setError('');
      const res = await transcribe(uri, target, true);
      if (!live.current) return;
      if (countWords(res.text) < 1) { missed(t('We could not hear enough speech. Try again a little closer to the mic.')); return; }
      misses.current = 0;
      spoken.current.sec += duration;
      spoken.current.words += countWords(res.text);
      lock.current = false; handed = true; // from here the call may take the lock itself, to open the microphone
      await answer(res.text);
    } catch (e) {
      setBusy(null);
      setError(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      if (!handed) lock.current = false;
      if (again && live.current) listenRef.current(true).then(() => { if (live.current && micOpen.current) setError(t('I did not catch that. I am listening again.')); });
    }
  }

  const listenRef = useRef(listen);
  const doneRef = useRef(done);
  useEffect(() => { listenRef.current = listen; doneRef.current = done; });

  /** Close the microphone and throw the take away (nothing is sent). */
  const micOff = useCallback(async (why: string) => {
    setHandsFree(false); auto.current.on = false;
    thrown.current = true; micOpen.current = false;
    try { await recorder.stop(); } catch {}
    if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (!live.current) return;
    setBusy(null);
    setError(why);
  }, [recorder]);

  // The call hears when the answer is over: a voice, then a pause. Read from the recorder's loudness four
  // times a second into plain variables; the screen is not redrawn by this.
  useEffect(() => {
    if (!listening) return;
    let floor = 1, voiced = 0, quietAt = 0; const began = Date.now();
    const id = setInterval(() => {
      let st; try { st = recorder.getStatus(); } catch { return; }
      if (st.metering == null) return; // this device does not report loudness: the answer ends with a tap
      const lv = levelOf(st.metering); const now = Date.now();
      floor = Math.min(floor, lv);
      const loud = lv > Math.max(0.2, floor + 0.15);
      if (loud) { voiced++; quietAt = 0; }
      else if (voiced >= 2 && !quietAt && lv < floor + 0.1) quietAt = now;
      if (voiced >= 2 && quietAt && now - quietAt >= QUIET_MS && now - began >= 1500) { clearInterval(id); doneRef.current(); }
      else if (voiced < 2 && now - began >= WAIT_MS) { clearInterval(id); micOff(t('I did not hear you, so I turned the microphone off. Tap it when you are ready.')); }
    }, 250);
    return () => clearInterval(id);
  }, [listening, recorder, micOff, t]);

  // Leaving the app closes the microphone: nothing is recorded in the background.
  useEffect(() => {
    if (!listening) return;
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') micOff(t('The microphone was turned off while you were away. Tap it to go on.')); });
    return () => sub.remove();
  }, [listening, micOff, t]);

  // An answer has no fixed limit in the conversation, but a minute is plenty; it then ends by itself.
  useEffect(() => {
    // done() is async: it stops the recorder first and only then updates state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (listening && seconds >= MAX_SEC) done(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, listening]);

  // Once his things are packed and he has flown, save what he learned, then move on.
  // What flies into the bag: Santa's short summaries of what he learned, never the learner's transcript.
  const insights = useMemo<Insight[]>(() => {
    if (!learned) return [{ kind: 'goal', text: t('Your goals') }, { kind: 'challenge', text: t('Your challenges') }, { kind: 'noticed', text: t('How you speak') }];
    const out: Insight[] = [
      ...learned.goals.slice(0, 2).map((x) => ({ kind: 'goal' as const, text: x })),
      ...learned.challenges.slice(0, 2).map((x) => ({ kind: 'challenge' as const, text: x })),
      ...learned.noticed.slice(0, 1).map((x) => ({ kind: 'noticed' as const, text: x })),
    ];
    if (out.length < 5 && learned.focus) out.push({ kind: 'focus', text: learned.focus });
    return out.slice(0, 5);
  }, [learned, t]);
  const [saved, setSaved] = useState<string[]>([]);
  async function save() {
    const steps: string[] = [];
    if (learned) {
      patchProfile({
        santa: {
          at: Date.now(), goals: learned.goals, challenges: learned.challenges, noticed: learned.noticed, focus: learned.focus,
          ...(learned.level ? { level: learned.level } : null),
          // Pace only from real voice answers, and only with enough of them to mean something.
          ...(spoken.current.sec >= 20 && spoken.current.words >= 30 ? { pace: Math.round((spoken.current.words / spoken.current.sec) * 60) } : null),
        },
        ...(learned.goal ? { goal: learned.goal } : null),
      });
      steps.push(t('Saved what Santa learned about you'));
      if (learned.goal) steps.push(t('Your focus: {goal}', { goal: t(CONTEXTS.find((c) => c.key === learned.goal)?.label || 'Casual') }));
    }
    if (learned) steps.push(t('Analyzed your first conversation for your starting profile'));
    if (learned?.level) steps.push(learned.level.cefr ? t('First level estimate: {level}', { level: learned.level.cefr }) : learned.level.native ? t('Native speaker: no level, we look at how you communicate') : t('Not enough speech yet for a level estimate'));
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
  // 3D Santa (web): null while it loads, then true, or false when this device cannot show it.
  const [three, setThree] = useState<boolean | null>(SANTA_3D ? null : false);
  const vol = useRef(1);
  // The last line: 'no' before it starts, 'saying', then 'done'. 'off' once the goodbye was skipped or ended.
  const finale = useRef<'no' | 'saying' | 'done' | 'off'>('no');
  const wantLogo = useRef(false);
  const toLogo = useCallback(() => { finale.current = 'off'; stopSpeaking(); setPhase('logo'); }, []);
  // The goodbye: his last line is fetched as the scene starts, and said when the sleigh is about to leave.
  const [lineSaid, setLineSaid] = useState(false);
  // While he gathers the answers into his bag he keeps talking. Said once; his last line waits for it.
  const bagLines = useRef<string[]>([]);
  const bagSaid = useRef<Promise<void> | null>(null);
  const sayBag = useCallback(() => {
    if (bagSaid.current) return;
    const on = () => live.current && finale.current !== 'off';
    bagSaid.current = (async () => {
      const lines = bagLines.current;
      for (const [i, text] of lines.entries()) {
        if (!on()) return;
        if (lines[i + 2]) preloadSpeech(lines[i + 2], target, 'santa', 'talk');
        const key = keyFor();
        setLine({ text, key });
        setBusy('speaking');
        setLaughing(false);
        try { await speakAndWait(key, text, target, 'santa', on, 'talk'); } catch {}
      }
      if (on()) { setBusy(null); setLine(null); }
    })();
  }, [target]);
  useEffect(() => { if (phase === 'bag') FINALE.forEach((text) => preloadSpeech(text, 'en', 'santa', 'finale')); }, [phase]);
  const sayFinale = useCallback(async () => {
    if (finale.current !== 'no') return; // once only, also when 3D is lost half way
    finale.current = 'saying';
    const on = () => live.current && finale.current === 'saying';
    try { await bagSaid.current; } catch {} // he finishes what he was saying over the bag first
    for (const [i, text] of FINALE.entries()) {
      if (!on()) return;
      const key = keyFor();
      setLine({ text, key });
      setBusy('speaking');
      setLaughing(i === FINALE.length - 1);
      // The laugh grows fainter as he flies away.
      vol.current = 1;
      const fade = i === FINALE.length - 1 ? setInterval(() => { if (speechClock()?.key !== key) return; vol.current = Math.max(0.3, vol.current - 0.05); setSpeechVolume(vol.current); }, 250) : null;
      try { await speakAndWait(key, text, 'en', 'santa', on, 'finale'); } catch {} finally { if (fade) clearInterval(fade); }
    }
    if (!on()) return;
    finale.current = 'done';
    setBusy(null); setLaughing(false); setLine(null); setLineSaid(true);
    if (wantLogo.current) toLogo();
  }, [toLogo]);
  // Without 3D (phone apps, no WebGL) the drawn goodbye plays; he says the same line as the sleigh leaves.
  useEffect(() => {
    if (phase !== 'bag' || three !== false) return;
    sayBag();
    const id = setTimeout(sayFinale, reduced ? 500 : 7600);
    return () => clearTimeout(id);
  }, [phase, three, sayFinale, sayBag, reduced]);
  // The drawn goodbye is shorter than what he says: when it ends first, the logo waits for him (26 s at most).
  const after2d = useCallback(() => {
    if (finale.current === 'done') return toLogo();
    wantLogo.current = true;
    setTimeout(() => { if (live.current && finale.current !== 'off') toLogo(); }, 26000);
  }, [toLogo]);
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  const onShown = useCallback(() => { setPhase('profile'); saveRef.current(); }, []);

  const mood: SantaMood = phase === 'hello' ? 'happy' : busy === 'speaking' ? 'speaking' : busy === 'listening' ? 'listening' : busy === 'thinking' || busy === 'hearing' ? 'thinking' : 'idle';
  const onThree = useCallback((ok: boolean) => setThree(ok), []);
  const use3d = three === true;
  // The real size of the screen area (inside the phone frame on a computer, not the browser window).
  const [box, setBox] = useState({ w: width, h: height });
  const [topH, setTopH] = useState(insets.top + 56);
  const santaSize = three !== false ? Math.min(box.h * (box.h < 700 ? 0.36 : 0.44), 400) : Math.min(box.w * 0.62, box.h * 0.34, 260);
  const [drag] = useState(makeDrag);
  const notes = useMemo<Santa3DNote[] | null>(
    () => (phase === 'bag' ? insights.map((x) => ({ label: t(KIND[x.kind].label), text: x.text, color: KIND[x.kind].color })) : null),
    [phase, insights, t],
  );

  if (phase === 'bag' && !three) {
    return <SantaFarewell insights={insights} reduced={reduced} onDone={after2d} />;
  }
  if (phase === 'logo' || phase === 'profile') {
    return <LogoReveal reduced={reduced} saved={saved} onShown={onShown} name={base.name} hasProfile={!!learned} />;
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <LinearGradient
        colors={['#2A0618', '#7A1046', '#C2185B', colors.brand]}
        locations={[0, 0.38, 0.75, 1]}
        style={{ flex: 1 }}
        onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1) setBox({ w, h }); }}
      >
        {phase === 'bag' || use3d ? null : <Snow reduced={reduced} />}
        {three !== false ? (
          <Santa3D
            key="santa3d"
            mood={mood}
            laughing={laughing}
            line={line?.text}
            lineKey={line?.key}
            reduced={reduced}
            slotTop={topH + 4}
            slotHeight={santaSize - 20}
            farewell={notes}
            turner={drag.turner}
            onReady={onThree}
            onFarewellDone={toLogo}
            onCue={sayFinale}
            onPack={sayBag}
            lineSaid={lineSaid}
            captionTop={insets.top + 60}
          />
        ) : null}
        {phase === 'bag' ? (
          <View style={[styles.top, { paddingTop: insets.top + 10, justifyContent: 'flex-end' }]}>
            <Pressable onPress={() => { tap(); toLogo(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
              <T w="semibold" size={14} color={colors.white}>{t('Skip')}</T>
              <Ionicons name="play-skip-forward" size={14} color={colors.white} />
            </Pressable>
            {line && busy === 'speaking' ? (
              <View style={[styles.finale, { top: insets.top + 64 }]} accessibilityLiveRegion="polite">
                <T w="bold" size={20} color="#FFE9A8" style={{ textAlign: 'center' }} content>{line.text}</T>
              </View>
            ) : null}
          </View>
        ) : (
        <>
        <View style={[styles.top, { paddingTop: insets.top + 10 }]} onLayout={(e) => { const h = e.nativeEvent.layout.height; if (Math.abs(h - topH) > 1) setTopH(h); }}>
          <T w="semibold" size={14} color="rgba(255,255,255,0.8)">{t('Meet Santa')}</T>
          <Pressable onPress={() => { tap(); leave(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
            <T w="semibold" size={14} color={colors.white}>{t('Skip')}</T>
            <Ionicons name="play-skip-forward" size={14} color={colors.white} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled" bounces={false}>
          {three !== false ? (
            // Only the 3D Santa is shown where 3D works: no drawn Santa first while it loads.
            // Santa himself is drawn on the canvas behind; this is his place, and where a drag turns him.
            <View style={{ height: santaSize, marginTop: 4, alignItems: 'center', justifyContent: 'flex-end' }} {...drag.pan.panHandlers}>
              {listening ? <Animated.View style={[styles.listenGlow, { transform: [{ scaleX: grow(meter.level, 0.5) }] }]} /> : null}
              {three === true && phase === 'hello' ? <T size={11} color="rgba(255,255,255,0.6)">{t('Drag to turn Santa around')}</T> : null}
            </View>
          ) : (
            <View style={{ alignItems: 'center', marginTop: 4 }}>
              {listening ? <Animated.View style={[styles.listenRing, { width: santaSize, height: santaSize, borderRadius: santaSize / 2, transform: [{ scale: grow(meter.level, 0.18) }] }]} /> : null}
              <SantaCharacter mood={mood} line={line?.text} lineKey={line?.key} size={santaSize} reduced={reduced} waving={phase === 'hello'} />
            </View>
          )}

          <View style={styles.bubble} accessibilityLiveRegion="polite">
            {phase === 'hello' ? (
              <>
                <T w="bold" size={20} color={colors.ink}>{t('Ho! Ho! Hooo! I am Santa Lango.')}</T>
                <T size={15} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('Before you go into Lango, let us talk for a few minutes, so Lango can get to know you. It works like a call: I ask, you answer.')}</T>
              </>
            ) : (busy === 'thinking' && !line) || !line ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ActivityIndicator color={colors.brand} />
                <T size={15} color={colors.inkSoft}>{t('Santa is getting ready...')}</T>
              </View>
            ) : (
              <SyncedLine key={line.key} text={line.text} lineKey={line.key} done={saidKey === line.key || busy !== 'speaking'} waiting={t('Santa is getting ready...')} />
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
                <Pressable onPress={begin} style={({ pressed }) => [styles.big, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Start the call with Santa')}>
                  <Ionicons name="call" size={22} color={colors.white} />
                  <T w="semibold" size={17} color={colors.white}>{t('Start the call with Santa')}</T>
                </Pressable>
                <T size={12} color="rgba(255,255,255,0.75)" style={{ textAlign: 'center', marginTop: 10, maxWidth: 340 }}>
                  {t('After Santa speaks, the microphone turns on by itself so you can answer. You always see when it is on, and you can turn it off. Santa uses the AI coach to understand you. He does not create a voiceprint, and you can skip any time.')}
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
                  // A second tap right after the microphone opened is a double tap, not "I am done".
                  onPress={() => (listening ? (Date.now() - openedAt.current > 900 ? done() : undefined) : listen())}
                  disabled={!listening && !!busy}
                  style={({ pressed }) => [styles.mic, listening && styles.micOn, { opacity: !listening && busy ? 0.45 : pressed ? 0.9 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t(listening ? 'Done talking' : 'Answer Santa')}
                >
                  {listening ? <Animated.View style={[styles.micPulse, { transform: [{ scale: grow(meter.level, 0.35) }] }]} /> : null}
                  <Ionicons name="mic" size={30} color={colors.white} />
                </Pressable>
                {listening ? (
                  <View style={styles.live}>
                    <View style={styles.liveDot} />
                    <T w="bold" size={11} color={colors.white}>{t('MICROPHONE ON')}</T>
                  </View>
                ) : null}
                <T w="semibold" size={14} color={colors.white} style={{ marginTop: 8 }}>
                  {t(listening ? (meter.status.metering ? 'Santa is listening. Just talk: he answers when you stop.' : 'Santa is listening. Tap when you are done.') : busy === 'hearing' ? 'Santa is listening back...' : busy === 'thinking' ? 'Santa is thinking...' : busy === 'speaking' ? 'Santa is talking...' : 'Tap to answer Santa')}
                </T>
              </>
            )}
            {phase === 'talk' && listening ? (
              <Pressable onPress={() => micOff('')} hitSlop={8} style={{ marginTop: 12 }} accessibilityRole="button">
                <T w="semibold" size={13} color="rgba(255,255,255,0.8)" style={{ textDecorationLine: 'underline' }}>{t('Turn the microphone off')}</T>
              </Pressable>
            ) : null}
            {phase === 'talk' && !listening ? (
              <Pressable onPress={() => setTyping((v) => !v)} hitSlop={8} style={{ marginTop: 12 }} accessibilityRole="button">
                <T w="semibold" size={13} color="rgba(255,255,255,0.8)" style={{ textDecorationLine: 'underline' }}>{t(typing ? 'Speak instead' : 'Type instead')}</T>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
        </>
        )}
      </LinearGradient>
    </KeyboardAvoidingView>
  );
}

/**
 * Santa's words, shown in time with his voice: each word appears as he reaches it, and nothing is shown
 * before the sound starts. The words still to come take their place unseen, so the bubble does not jump.
 */
function SyncedLine({ text, lineKey, done, waiting }: { text: string; lineKey: string; done: boolean; waiting: string }) {
  const parts = useMemo(() => text.split(/(\s+)/), [text]);
  const total = useMemo(() => parts.filter((x) => x.trim()).length, [parts]);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (done) return;
    const id = setInterval(() => {
      const c = speechClock();
      if (!c || c.key !== lineKey) return;
      const dur = c.duration > 0 ? c.duration : text.length / 14;
      const k = Math.min(total, Math.ceil(((c.at + 0.2) / dur) * total));
      setN((p) => (k > p ? k : p));
    }, 130);
    return () => clearInterval(id);
  }, [done, lineKey, text, total]);
  if (!done && n === 0) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <ActivityIndicator color={colors.brand} />
        <T size={15} color={colors.inkSoft}>{waiting}</T>
      </View>
    );
  }
  let seen = 0, cut = parts.length;
  if (!done) for (let i = 0; i < parts.length; i++) { if (parts[i].trim()) seen++; if (seen > n) { cut = i; break; } }
  return (
    <T size={16} style={{ lineHeight: 24 }} content accessibilityLabel={text}>
      {parts.slice(0, cut).join('')}
      {cut < parts.length ? <T size={16} color="transparent" content>{parts.slice(cut).join('')}</T> : null}
    </T>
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

/**
 * A clean white screen, and the real Lango logo builds itself: the tall bar rises, the speech bubble pops
 * out, its three dots appear one by one. Then the name, and the profile is saved, step by real step.
 * The shapes are the ones of the Logo component (100 x 100 units), not a new logo.
 */
function LogoReveal({ reduced, saved, onShown, name, hasProfile }: { reduced: boolean; saved: string[]; onShown: () => void; name: string; hasProfile: boolean }) {
  const { t } = useT();
  const [v] = useState(() => new Animated.Value(reduced ? 6 : 0));
  const shown = useRef(false);
  useEffect(() => {
    const end = () => { if (!shown.current) { shown.current = true; onShown(); } };
    if (reduced) { end(); return; }
    const a = Animated.timing(v, { toValue: 6, duration: 2000, easing: Easing.linear, useNativeDriver: NATIVE });
    a.start(end);
    return () => a.stop();
  }, [v, reduced, onShown]);
  const k = 1.3; // 130 px logo
  const at = (keys: [number, number][]) => v.interpolate({ inputRange: keys.map((x) => x[0]), outputRange: keys.map((x) => x[1]), extrapolate: 'clamp' });
  const steps = hasProfile ? 5 : 1;
  return (
    <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ width: 100 * k, height: 100 * k }} accessibilityRole="image" accessibilityLabel="Lango AI">
        {/* soft ring that opens once the logo is complete */}
        <Animated.View style={[styles.logoRing, { left: 50 * k - 75, top: 50 * k - 75, opacity: at([[3, 0], [3.3, 0.5], [5, 0]]), transform: [{ scale: at([[3, 0.6], [5, 1.9]]) }] }]} />
        <Animated.View style={{ position: 'absolute', left: 10 * k, top: 4 * k, width: 27 * k, height: 88 * k, borderRadius: 13.5 * k, backgroundColor: colors.brand, opacity: at([[0, 0], [0.2, 1]]), transform: [{ translateY: at([[0, 44 * k], [0.9, 0]]) }, { scaleY: at([[0, 0.05], [0.9, 1]]) }] }} />
        <Animated.View style={{ position: 'absolute', left: 40 * k, top: 80 * k, opacity: at([[1.1, 0], [1.3, 1]]) }}>
          <Svg width={12 * k} height={12 * k} viewBox="0 0 12 12"><Path d="M0 12 L6 0 L12 12 Z" fill={colors.brand} /></Svg>
        </Animated.View>
        <Animated.View style={{ position: 'absolute', left: 41 * k, top: 50 * k, width: 54 * k, height: 38 * k, borderRadius: 19 * k, backgroundColor: colors.brand, opacity: at([[0.9, 0], [1.1, 1]]), transform: [{ scale: at([[0.9, 0.2], [1.25, 1.12], [1.45, 1]]) }] }} />
        {[56, 68, 80].map((x, i) => (
          <Animated.View key={x} style={{ position: 'absolute', left: (x - 4.2) * k, top: (69 - 4.2) * k, width: 8.4 * k, height: 8.4 * k, borderRadius: 4.2 * k, backgroundColor: colors.white, opacity: at([[1.5 + i * 0.25, 0], [1.6 + i * 0.25, 1]]), transform: [{ scale: at([[1.5 + i * 0.25, 0], [1.65 + i * 0.25, 1.4], [1.8 + i * 0.25, 1]]) }] }} />
        ))}
      </View>
      <Animated.View style={{ alignItems: 'center', opacity: at([[2.4, 0], [3, 1]]), transform: [{ translateY: at([[2.4, 12], [3, 0]]) }] }}>
        <T w="extrabold" size={34} color={colors.ink} style={{ marginTop: 14 }}>Lango AI</T>
        <T size={15} color={colors.inkSoft} style={{ marginTop: 2, textAlign: 'center' }} accessibilityLiveRegion="polite">
          {hasProfile ? (name ? t('Preparing your communication profile, {name}...', { name }) : t('Preparing your communication profile...')) : t('Getting things ready...')}
        </T>
      </Animated.View>
      <View style={styles.loadTrack}>
        <View style={[styles.loadFill, { width: `${Math.min(100, (saved.length / steps) * 100)}%` }]} />
      </View>
      <View style={{ marginTop: 18, gap: 10, minHeight: 110, alignSelf: 'stretch', maxWidth: 340, marginHorizontal: 'auto', width: '100%' }} accessibilityLiveRegion="polite">
        {saved.map((x) => (
          <View key={x} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="checkmark-circle" size={20} color={colors.good} />
            <T w="medium" size={14} color={colors.ink} style={{ flex: 1 }}>{x}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 6, width: '100%', maxWidth: 640, alignSelf: 'center' },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, minHeight: 40 },
  page: { paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1 },
  finale: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  listenGlow: { width: 150, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,211,110,0.85)' },
  listenRing: { position: 'absolute', top: '10%', backgroundColor: 'rgba(255,211,110,0.28)' },
  bubble: { marginTop: 14, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, minHeight: 72, justifyContent: 'center' },
  me: { marginTop: 10, alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.md, padding: 12 },
  big: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 28, paddingVertical: 16, minHeight: 56 },
  mic: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.25)' },
  micOn: { backgroundColor: colors.brandDark, borderColor: '#FFD36E' },
  micPulse: { position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(255,211,110,0.35)' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF4D4D' },
  typeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: 'stretch' },
  input: { flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 10, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  word: { position: 'absolute', backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, maxWidth: 160 },
  logoRing: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 3, borderColor: colors.brand },
  loadTrack: { marginTop: 22, width: '100%', maxWidth: 340, height: 6, borderRadius: 3, backgroundColor: colors.cardMuted, overflow: 'hidden' },
  loadFill: { height: 6, borderRadius: 3, backgroundColor: colors.brand },
});
