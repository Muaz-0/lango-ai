// Meeting Santa: the first conversation. A drawn Santa in Lango's colours with snow and Christmas lights,
// and a short call. The person taps "Call Santa" once; then the microphone opens by itself on their turn and
// closes after they have gone quiet (src/lib/turnEnd.ts), so nothing has to be pressed. It never opens while he is
// talking or while the app is not in front, a sign shows it is on, and "End call" is always there. A tap
// still ends a turn at once, and typing instead works.
// (The owner chose this drawn version on 22 December 2026 over the later 3D ones; on 23 December asked for
// Lango's colours instead of the night sky, a Santa who says little, a more cinematic goodbye, and then a
// hands-free call that never cuts them off.)
// He starts by asking about their day (src/lib/santaScript.ts). The live coach (api/agent.js, step "santa")
// answers what it heard, asks the next question, and at the end makes his joke and the profile from the real
// answers. His voice is the Santa voice of the server (or the device's own voice
// when that cannot be reached), and his mouth follows it.
// The answers are really used: they are coached like any recording and become the person's first session.
// When he is done, he says he is putting their wishes in his bag while their answers fly into it, boards
// his sleigh and flies off saying goodbye (SantaFarewell); the Lango logo appears, his notes are saved to the
// profile, and the Live Coach step follows.
// Skip is visible all the time. Skipping the conversation saves nothing: no profile is made up, and he can
// be met later from Profile.
// The route (src/app/santa.tsx) loads this file only when it opens.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, KeyboardAvoidingView, type LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync } from 'expo-audio';
import { Logo, T, tap } from '@/components/ui';
import { ChristmasLights, SnowGround } from '@/components/SantaScene';
import { SantaCharacter, type SantaMood } from '@/components/SantaCharacter';
import { SantaFarewell } from '@/components/SantaFarewell';
import { SnowFall } from '@/components/SnowFall';
import { FriendlyError, santaTurn, transcribe, type ChatLine, type SantaProfile } from '@/lib/api';
import { buildSession } from '@/lib/pipeline';
import type { Session } from '@/lib/types';
import { grow, levelOf } from '@/lib/recorderMeter';
import { hear, newTurn, spoke } from '@/lib/turnEnd';
import { openCallMeter, restCallMeter, wakeCallMeter } from '@/lib/callMeter';
import { callRecorder, closeCallMic, isApplePhoneWeb, openCallMic } from '@/lib/callAudio';
import { SANTA_ANSWERS, SANTA_LINES, SANTA_SHORT_EXTRA, santaGoodbye, santaHmm, santaPacking, santaStep, type SantaLang } from '@/lib/santaScript';
import { useMic } from '@/lib/useMic';
import { useMicHold } from '@/lib/liveCoach';
import { ensureAiConsent } from '@/lib/consent';
import { countWords } from '@/lib/analysis';
import { preloadSpeech, speakAndWait, speechReady, stopSpeaking, useSpeaker } from '@/lib/voice';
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
  // The call opens the microphone by itself on the person's turn, until something says it should not: they
  // chose to type, the microphone was refused or turned off, or nothing at all was heard.
  const [handsFree, setHandsFree] = useState(true);
  const auto = useRef(true);
  const setAuto = (on: boolean) => {
    auto.current = on;
    setHandsFree(on);
    if (!on) closeCallMic(); // nothing stays connected once the call no longer listens by itself
  };
  const typingNow = useRef(false);
  // A take with nothing in it reopens the microphone once, not for ever.
  const misses = useRef(0);
  // The same start and stop as Record and Talk (src/lib/useMic.ts): permission is asked without opening
  // the mic twice, a recorder that never answers stop is given up after a few seconds, the Live Coach
  // stands aside, and the hook releases the mic however the screen is left.
  const [ownRecorder] = useState(callRecorder);
  const mic = useMic(PRESET, { recorder: ownRecorder });
  const { meter } = mic;
  const listening = busy === 'listening';
  useMicHold(phase !== 'hello'); // no Live Coach during the call, so it never records Santa or the answers
  // The loudness was read and no voice was in it: such a take is never sent.
  const onlyNoise = useRef(false);
  useEffect(() => () => {
    live.current = false;
    stopSpeaking();
    restCallMeter();
  }, []);
  const seconds = meter.status.seconds;

  const base = { target, lang, variety, name: (profile?.name || '').trim().split(/\s+/)[0], native: profile?.native };
  const leave = () => {
    stopSpeaking();
    mic.cancel();
    if (mic.live()) mic.stop();
    away();
  };
  // Where the meeting leads: a new learner to the Live Coach step, anyone else back to where they were.
  const away = () => {
    if (isFirst) router.replace({ pathname: '/live-coach', params: { first: '1' } });
    else if (router.canGoBack()) router.back();
    else router.replace('/home');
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
  // What he says over the goodbye scene: that their wishes go in his bag, then his goodbye.
  const stage = useRef<{ bag: string; bye: string } | null>(null);
  const [stageLine, setStageLine] = useState<string | null>(null);
  const stageSaid = useRef(false);
  const wantLogo = useRef(false);

  // How long a silence ends the answer to the question he just asked.
  const quiet = useRef<number | undefined>(undefined);
  const speakIn = (target in SANTA_LINES ? target : 'en') as SantaLang;

  /** After each answer he says what he heard and asks the next question; after the last one the AI wraps up. */
  // The turn that failed, so it can be sent again without recording again.
  const [failed, setFailed] = useState<ChatLine[] | null>(null);
  async function turn(next: ChatLine[]) {
    setBusy('thinking');
    setError('');
    setFailed(null);
    try {
      const answers = next.filter((m) => m.role === 'me').length;
      const step = santaStep(speakIn, base.name, answers, variety);
      // While the AI reads an answer he makes a sound, or says what he is doing: it fills the wait, and is only
      // said if it can start at once.
      const ack = step ? santaHmm(speakIn, variety) : santaPacking(speakIn, variety);
      const ask = (lines: string[], quietMs: number) => {
        setHistory([...next, ...lines.map((text) => ({ role: 'coach' as const, text }))]);
        quiet.current = quietMs;
      };
      if (step && answers === 0) {
        ask(step.lines, step.quietMs);
        preloadSpeech(step.lines[0], target, 'santa', 'reply');
        preloadSpeech(santaHmm(speakIn, variety), target, 'santa', 'reply');
        await sayLines(step.lines);
        if (live.current) yourTurn();
        return;
      }
      const reply = santaTurn(base, next, !step);
      reply.catch(() => {}); // handled below, after he has said his word
      // The line for the end is fetched while they answer his last question.
      if (answers === 2) preloadSpeech(santaPacking(speakIn, variety), target, 'santa', 'reply');
      if (speechReady(ack, target, 'santa', 'reply')) {
        const key = keyFor();
        setLine({ text: ack, key });
        setBusy('speaking');
        await speakAndWait(key, ack, target, 'santa', () => live.current, 'reply').catch(() => {});
        if (!live.current) return;
        setBusy('thinking');
      }
      if (step) {
        // His answer to what he heard. When the AI cannot be reached in time he asks his own question instead.
        // The last question is always his own, about their wishes: only his reaction comes from the AI then.
        const lines = await reply.then(
          (x) => (!x.lines?.length ? step.lines : answers === SANTA_ANSWERS - 1 ? [x.lines[0], step.lines[1]] : x.lines),
          () => step.lines,
        );
        if (!live.current) return;
        ask(lines, step.quietMs);
        await sayLines(lines);
        if (live.current) yourTurn();
        return;
      }
      const r = await reply;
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
        stage.current = santaGoodbye(speakIn, base.name, variety);
        preloadSpeech(stage.current.bag, target, 'santa', 'reply');
        preloadSpeech(stage.current.bye, target, 'santa', 'farewell');
      }
      await sayLines(r.lines);
      if (r.done && live.current) {
        setLearned(r.profile);
        setPhase('bag');
      } else if (live.current) yourTurn();
    } catch (e) {
      if (!live.current) return;
      closeCallMic(); // not while the call waits for "Try again"
      setBusy(null);
      setFailed(next);
      setError(e instanceof FriendlyError ? e.message : t('Santa lost his train of thought. Please try again.'));
    }
  }

  /** Asks for the microphone while the tap that started the call is still fresh, without recording anything. */
  async function askForMic(): Promise<boolean> {
    try {
      if (Platform.OS !== 'web') return (await requestRecordingPermissionsAsync()).granted;
      // An iPhone keeps this connection, muted, for the whole call (src/lib/callAudio.ts).
      if (isApplePhoneWeb()) { await openCallMic(); return true; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((x) => x.stop());
      return true;
    } catch {
      return false;
    }
  }

  async function begin() {
    wakeCallMeter(); // inside the tap, before anything is awaited
    if (lock.current) return;
    lock.current = true;
    try {
      // Nothing the person says goes to the AI before they agree.
      if (!(await ensureAiConsent(profile, patchProfile))) { restCallMeter(); return; }
      if (!live.current) return;
      tap('medium');
      if (!(await askForMic())) { setAuto(false); setError(t('Santa needs the microphone to hear you. You can also type instead.')); }
      if (!live.current) return;
      setPhase('talk');
    } finally {
      lock.current = false;
    }
    await turn([]);
  }

  /** The person's turn: the microphone opens a moment after Santa stops talking. */
  function yourTurn(after = 150) {
    setTimeout(() => {
      if (!live.current) return;
      if (typingNow.current) closeCallMic();
      else if (auto.current) listenRef.current(true);
    }, after);
  }

  async function answer(text: string) {
    const said = text.trim();
    if (!said) return;
    setHeard(said);
    setTyping(false);
    setDraft('');
    await turn([...history, { role: 'me', text: said }]);
  }

  async function listen(fromCall = false) {
    if (lock.current || (busy && !fromCall)) return;
    // The call never opens the microphone while the app is not in front.
    if (fromCall && AppState.currentState !== 'active') { setAuto(false); return; }
    if (!fromCall) { wakeCallMeter(); setAuto(true); misses.current = 0; setError(''); }
    // A second tap while the mic is starting answers 'busy' and changes nothing.
    const r = await mic.start();
    if (!live.current) return;
    if (r === 'recording') {
      // Chosen to type while it was starting: close it again and send nothing.
      if (typingNow.current) { await mic.stop(); return; }
      // The phone was locked or the app left while it was starting: close it, send nothing.
      if (AppState.currentState !== 'active') { await mic.stop(); setAuto(false); return; }
      setBusy('listening');
      tap('medium');
    } else if (r === 'denied') { setAuto(false); setError(t('Santa needs the microphone to hear you. You can also type instead.')); }
    // Right after his voice a phone can refuse the microphone for a moment: the call tries once more.
    else if (r === 'failed' && fromCall && misses.current < 1) { misses.current++; yourTurn(600); }
    else if (r === 'failed') { setAuto(false); setError(t('Could not start the microphone. You can type instead.')); }
  }

  /** A take with nothing usable in it: the call listens once more, then waits for a tap. */
  function missed(message: string) {
    setBusy(null);
    setError(message);
    if (auto.current && misses.current < 1) { misses.current++; yourTurn(); } else setAuto(false);
  }

  async function done() {
    if (lock.current) return;
    lock.current = true;
    try {
      const take = await mic.stop();
      if (!take) return;
      const { uri, duration } = take;
      if (!uri || duration < 1) { missed(t('That was very short. Hold on a moment longer next time.')); return; }
      setBusy('hearing');
      const res = await transcribe(uri, target, true);
      if (!live.current) return;
      if (countWords(res.text) < 1) { missed(t('We could not hear enough speech. Try again a little closer to the mic.')); return; }
      misses.current = 0;
      spoken.current += res.duration ?? duration;
      spokenN.current += 1;
      lock.current = false;
      await answer(res.text);
    } catch (e) {
      // One lost answer does not end the hands-free call: he listens once more, and says it must be repeated.
      // Not when the server asks to wait: then the next try is the person's tap.
      if (!live.current) return;
      const why = e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.');
      if (e instanceof FriendlyError && e.code === 'rate_limited') { setBusy(null); setAuto(false); setError(why); }
      else missed(`${why} ${t('Please say that again.')}`);
    } finally {
      lock.current = false;
    }
  }

  /** Closes the microphone and throws the take away: nothing is sent. */
  async function micOff(why: string) {
    if (lock.current) return;
    lock.current = true;
    try {
      await mic.stop();
      if (!live.current) return;
      setAuto(false);
      setBusy(null);
      setError(why);
    } finally { lock.current = false; }
  }

  /** The phone took the microphone away in the middle of an answer (Siri, a call, a headset). */
  async function lost() {
    if (lock.current) return;
    if (!onlyNoise.current) { done(); return; }
    lock.current = true;
    try { await mic.stop(); } finally { lock.current = false; }
    if (live.current) missed(t('Please say that again.'));
  }

  const listenRef = useRef(listen);
  const lostRef = useRef(lost);
  const doneRef = useRef(done);
  const micOffRef = useRef(micOff);
  useEffect(() => { listenRef.current = listen; doneRef.current = done; micOffRef.current = micOff; lostRef.current = lost; });

  // The call notices when the answer is over: a voice, then a long silence. The loudness is read five times
  // a second into plain variables, so the screen is not redrawn by it.
  useEffect(() => {
    if (!listening || !handsFree) return;
    const turnState = newTurn(Date.now(), quiet.current, SANTA_SHORT_EXTRA);
    let peak = 0;
    let gone = 0;
    onlyNoise.current = false;
    const own = openCallMeter(mic.recorder);
    const id = setInterval(() => {
      let st;
      try { st = mic.recorder.getStatus(); } catch { return; }
      if (ownRecorder) {
        gone = st.isRecording ? 0 : gone + 1;
        if (gone >= 8) { clearInterval(id); onlyNoise.current = !spoke(turnState); lostRef.current(); return; }
      }
      // Whichever of the two meters hears more: one of them can stay at silence on some phones.
      const a = own?.read() ?? null;
      const b = st.metering ?? null;
      const db = a == null ? b : b == null ? a : Math.max(a, b);
      // No loudness reported (or no meter is running): this turn ends with a tap.
      if (db == null || db <= -159) return;
      const level = levelOf(db);
      peak = Math.max(peak, level);
      const heardNow = hear(turnState, level, Date.now());
      onlyNoise.current = !spoke(turnState);
      if (heardNow === 'done') { clearInterval(id); doneRef.current(); }
      // Real silence for a long while: the microphone is closed and nothing is sent. A faint sound may be
      // a quiet voice, so then it stays on for the tap (or the time limit).
      else if (heardNow === 'nothing' && peak < 0.14) { clearInterval(id); micOffRef.current(t('I did not hear you, so the microphone is off. Tap it when you are ready.')); }
    }, 200);
    return () => { clearInterval(id); own?.close(); };
  }, [listening, handsFree, mic.recorder, ownRecorder, t]);

  // Leaving the app while he listens closes the microphone. That take is thrown away: nothing is sent, and he
  // does not answer to an empty room. The person taps the microphone again when they are back.
  useEffect(() => {
    if (!listening) return;
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'active' || lock.current) return;
      lock.current = true;
      try {
        await mic.stop();
        if (live.current) { setAuto(false); setBusy(null); setError(t('The microphone was turned off while you were away. Tap it to go on.')); }
      } finally { lock.current = false; }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, t]);

  // An answer has no fixed limit in the conversation, but a minute is plenty; it then ends by itself.
  useEffect(() => {
    // done() is async: it stops the recorder first and only then updates state.
    if (listening && seconds >= MAX_SEC) {
      if (handsFree && onlyNoise.current) micOff(t('I did not hear you, so the microphone is off. Tap it when you are ready.'));
      else done();
    }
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
    if (live.current) away();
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
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') return;
      stageOff.current = true;
      stopSpeaking();
      if (wantLogo.current) toLogo(); // the scene had already ended and was only waiting for him
    });
    return () => sub.remove();
  }, [phase, toLogo]);
  // The call is over: its meter costs nothing from here on.
  // On an iPhone his goodbye is part of the call: disconnecting the (muted) microphone would stop his voice there.
  useEffect(() => { if (phase === 'logo' || (phase === 'bag' && !ownRecorder)) restCallMeter(); }, [phase, ownRecorder]);
  // The scene can end before he has finished speaking: the logo waits until he has. The timer is only a net
  // for a voice that never reports its end.
  const afterScene = useCallback(() => {
    if (stageSaid.current || stageOff.current) return toLogo();
    wantLogo.current = true;
    logoTimer.current = setTimeout(() => { if (live.current) { stageOff.current = true; stopSpeaking(); toLogo(); } }, 12000);
  }, [toLogo]);
  const skipScene = useCallback(() => { stageOff.current = true; stopSpeaking(); toLogo(); }, [toLogo]);
  // The real size of the screen area (inside the phone frame on a computer, not the browser window).
  const [box, setBox] = useState({ w: width, h: height });
  const onBox = useCallback((e: LayoutChangeEvent) => { const { width: w, height: h } = e.nativeEvent.layout; setBox((b) => (b.w === w && b.h === h ? b : { w, h })); }, []);
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  const onShown = useCallback(() => { setPhase('profile'); saveRef.current(); }, []);

  // He acts a line only while its sound is really playing. While the voice is still being made he thinks,
  // so his gestures and words never run ahead of his voice.
  const speaker = useSpeaker();
  const voiceComing = !!line && speaker.loadingKey === line.key;
  const mood: SantaMood = phase === 'hello' ? 'happy' : busy === 'speaking' ? (voiceComing ? 'thinking' : 'speaking') : busy === 'listening' ? 'listening' : busy === 'thinking' || busy === 'hearing' ? 'thinking' : 'idle';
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
        <ChristmasLights width={box.w} reduced={reduced} />
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={{ alignItems: 'center', marginTop: 4 }}>
            <SnowGround width={Math.min(box.w, 560)} height={Math.round(santaSize * 0.46)} />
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
                <T size={15} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('A short call before you start. Just talk, I am listening.')}</T>
              </>
            ) : (busy === 'thinking' && !line) || voiceComing ? (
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
            <Pressable onPress={() => { wakeCallMeter(); if (ownRecorder && auto.current) openCallMic().catch(() => {}); turn(failed); }} style={styles.retry} accessibilityRole="button" accessibilityLabel={t('Try again')}>
              <Ionicons name="refresh" size={16} color={colors.white} />
              <T w="semibold" size={14} color={colors.white}>{t('Try again')}</T>
            </Pressable>
          ) : null}

          <View style={{ marginTop: 18, alignItems: 'center' }}>
            {phase === 'hello' ? (
              <>
                <Pressable onPress={begin} style={({ pressed }) => [styles.big, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Call Santa')}>
                  <Ionicons name="call" size={22} color={colors.good} />
                  <T w="semibold" size={17} color={colors.brand}>{t('Call Santa')}</T>
                </Pressable>
                <T size={12} color="rgba(255,255,255,0.95)" style={{ textAlign: 'center', marginTop: 10, maxWidth: 340 }}>
                  {t('In the call the microphone turns on by itself when it is your turn. Santa does not create a voiceprint, and you can hang up any time.')}
                </T>
                {ownRecorder ? (
                  <T size={12} color="rgba(255,255,255,0.95)" style={{ textAlign: 'center', marginTop: 6, maxWidth: 340 }}>
                    {t('Your phone shows its microphone sign during the whole call, but Santa can only hear you on your turn.')}
                  </T>
                ) : null}
              </>
            ) : typing ? (
              <View style={styles.typeRow}>
                <TextInput value={draft} onChangeText={setDraft} placeholder={t('Type your answer')} placeholderTextColor={colors.inkFaint} style={styles.input} autoFocus multiline maxLength={500} />
                <Pressable onPress={() => { wakeCallMeter(); typedN.current += 1; typingNow.current = false; setAuto(false); answer(draft); }} disabled={!draft.trim() || !!busy} style={[styles.send, { opacity: draft.trim() && !busy ? 1 : 0.5 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
                  <Ionicons name="arrow-up" size={20} color={colors.brand} />
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.callRow}>
                  <Pressable
                    onPress={() => { const next = !typing; typingNow.current = next; setTyping(next); if (next && listening) micOff(''); }}
                    disabled={busy === 'thinking' || busy === 'hearing'}
                    style={styles.side}
                    accessibilityRole="button"
                    accessibilityLabel={t('Type instead')}
                  >
                    <View style={styles.sideIcon}><Ionicons name="chatbox-ellipses" size={20} color={colors.white} /></View>
                    <T w="semibold" size={11} color={colors.white} style={{ textAlign: 'center' }}>{t('Type instead')}</T>
                  </Pressable>
                  <View>
                    {listening ? <Animated.View style={[styles.micPulse, { transform: [{ scale: grow(meter.level, 0.45) }] }]} /> : null}
                    <Pressable
                      onPress={() => (listening ? done() : listen())}
                      disabled={!listening && !!busy}
                      style={({ pressed }) => [styles.mic, listening && styles.micOn, { opacity: !listening && busy ? 0.45 : pressed ? 0.9 : 1 }]}
                      accessibilityRole="button"
                      accessibilityLabel={t(listening ? 'Done talking' : 'Answer Santa')}
                    >
                      <Ionicons name={listening ? (handsFree ? 'mic' : 'stop') : 'mic'} size={30} color={listening ? colors.white : colors.brand} />
                    </Pressable>
                  </View>
                  <Pressable onPress={() => { tap(); leave(); }} style={styles.side} accessibilityRole="button" accessibilityLabel={t('End call')}>
                    <View style={[styles.sideIcon, styles.end]}><Ionicons name="call" size={20} color={colors.white} style={{ transform: [{ rotate: '135deg' }] }} /></View>
                    <T w="semibold" size={11} color={colors.white} style={{ textAlign: 'center' }}>{t('End call')}</T>
                  </Pressable>
                </View>
                <T w="semibold" size={14} color={colors.white} style={{ marginTop: 10, textAlign: 'center' }} accessibilityLiveRegion="polite">
                  {t(listening ? (handsFree ? 'Listening. Take your time.' : 'Santa is listening. Tap when you are done.') : busy === 'hearing' ? 'Santa is listening back...' : busy === 'thinking' ? (heard ? 'Santa is adding it to your profile...' : 'Santa is thinking...') : busy === 'speaking' ? 'Santa is talking...' : handsFree && !failed ? 'Your turn...' : 'Tap to answer Santa')}
                </T>
                {listening && handsFree ? <T size={12} color="rgba(255,255,255,0.9)" style={{ marginTop: 2 }}>{t('Or tap the microphone when you are done.')}</T> : null}
              </>
            )}
            {phase === 'talk' && typing ? (
              <Pressable onPress={() => { typingNow.current = false; setTyping(false); if (!busy && !failed) listen(); }} hitSlop={8} style={{ marginTop: 12 }} accessibilityRole="button">
                <T w="semibold" size={13} color="rgba(255,255,255,0.85)" style={{ textDecorationLine: 'underline' }}>{t('Speak instead')}</T>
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
  callRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 26 },
  side: { width: 74, alignItems: 'center', gap: 5 },
  sideIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  end: { backgroundColor: '#B3123F', borderWidth: 2, borderColor: colors.white },
  micPulse: { position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(255,255,255,0.35)' },
  mic: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.45)' },
  micOn: { backgroundColor: colors.ink, borderColor: colors.white },
  typeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: 'stretch' },
  input: { flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 10, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  logoRing: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 3, borderColor: 'rgba(255,255,255,0.8)' },
});
