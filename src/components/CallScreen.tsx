// A rehearsal as a real call. The person the learner described (or the one of a ready-made meeting) is on
// screen as a cartoon drawn from their description, speaks with one of the app's AI voices, and the two talk
// like on a phone: after the learner has tapped "Call", the microphone opens by itself on their turn and
// closes after they have gone quiet (src/lib/turnEnd.ts), so nothing has to be pressed between turns. It goes
// on until they end the call, and then the report is made.
// The same rules as the Santa call: the microphone never opens while the other person is talking or while the
// app is not in front, the screen always shows when it is on, "End call" is always there, a take with no voice
// in it is never sent, and it is patient (a pause to think does not end the turn). Opening this screen without
// the tap (a reload, a link) starts nothing: it waits for "Start the call".
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync } from 'expo-audio';
import { Button, T, fmtTime, tap } from '@/components/ui';
import type { CallMood } from '@/components/CallCharacter';
import { RehearsalReport, type Fix } from '@/components/RehearsalReport';
import { FriendlyError, agentChat, agentScene, agentWrap, hasApi, transcribe, type Level, type Wrap } from '@/lib/api';
import { countWords } from '@/lib/analysis';
import { callRecorder, closeCallMic, isApplePhoneWeb, openCallMic } from '@/lib/callAudio';
import { takeCall } from '@/lib/callStart';
import { mayUse } from '@/lib/planState';
import { openCallMeter, restCallMeter, wakeCallMeter } from '@/lib/callMeter';
import { ensureAiConsent, hasAiConsent } from '@/lib/consent';
import { useMicHold } from '@/lib/liveCoach';
import { meetingOf } from '@/lib/meetings';
import { grow, levelOf } from '@/lib/recorderMeter';
import { VOICES, briefOf, liveScenarios, type Scenario, type VoiceKey } from '@/lib/scenarios';
import { useStore } from '@/lib/store';
import { talkSession, type TalkMsg } from '@/lib/talkSession';
import { colors, radius } from '@/lib/theme';
import { hear, newTurn, spoke } from '@/lib/turnEnd';
import { useMic } from '@/lib/useMic';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { speakAndWait, stopSpeaking, useVoiceReady } from '@/lib/voice';

/** One answer has no limit in the conversation, but a minute is plenty; it then ends by itself and is sent. */
const MAX_SEC = 60;
/** How many lines of the call the server reads (api/agent.js keeps the last 40). */
const SENT = 40;
/** With no touch on the screen for this long, the call stops opening the microphone by itself and asks. */
const IDLE_MS = 15 * 60 * 1000;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

type Phase = 'hello' | 'talk' | 'ending' | 'report';
type Busy = null | 'connecting' | 'thinking' | 'speaking' | 'listening' | 'hearing';
/** Who is called: a ready-made meeting played by the learner's coach voice, or the person they described. */
type Cast = { key: string; title: string; name: string; role: string; voice: VoiceKey; custom: Scenario | null };


// The cartoon's code (the drawing and src/lib/look.ts) is fetched when a screen first shows a face, as one file of
// its own. It is not imported directly: a module shared by two lazily loaded screens would be moved into the code
// every visitor downloads at start.
type Face = typeof import('@/components/CallCharacter');
let faceCode: Face | null = null;
function useFace(): Face | null {
  const [face, setFace] = useState(faceCode);
  useEffect(() => {
    if (face) return;
    let on = true;
    import('@/components/CallCharacter').then((m) => { faceCode = m; if (on) setFace(m); }, () => {});
    return () => { on = false; };
  }, [face]);
  return face;
}

let seq = 0;
const newId = () => `c${Date.now().toString(36)}${seq++}`;

export default function CallScreen() {
  const router = useRouter();
  const { scene, sid } = useLocalSearchParams<{ scene?: string; sid?: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { t, lang } = useT();
  const { profile, patchProfile, addSession } = useStore();
  const { target, variety } = usePracticeLanguage();
  const reduced = useReducedMotion();
  const voiceReady = useVoiceReady(target);

  const scenarios = profile?.scenarios;
  const coachKey = profile?.coach;
  const cast: Cast | null = useMemo(() => {
    if (scene === 'custom') {
      const s = liveScenarios(scenarios).find((x) => x.id === sid);
      return s ? { key: 'custom', title: s.title || s.topic, name: (s.name || s.role || t('The other person')).slice(0, 20), role: s.role, voice: s.voice, custom: s } : null;
    }
    const m = meetingOf(scene);
    const v = VOICES.find((x) => x.key === coachKey) || VOICES[0];
    return m ? { key: m.key, title: t(m.title), name: v.name, role: t(m.with), voice: v.key, custom: null } : null;
  }, [scene, sid, scenarios, coachKey, t]);
  const gender = VOICES.find((v) => v.key === cast?.voice)?.gender || 'female';
  const face = useFace();
  const look = useMemo(() => (face ? face.fullLook(cast?.custom?.look, cast?.name || '', gender) : null), [face, cast, gender]);
  const room = face && look ? face.ROOM[look.outfit] : WALL;

  const savedLevel = profile?.levels?.[target];
  const level: Level = savedLevel || (profile?.santa?.level?.cefr as Level | null | undefined) || 'B1';
  const base = { target, lang, variety, coach: cast?.name || '', name: profile?.name || '', scene: cast?.key || '', ...(cast?.custom ? { custom: briefOf(cast.custom) } : null) };

  const [phase, setPhase] = useState<Phase>('hello');
  const [busy, setBusy] = useState<Busy>(null);
  const [messages, setMessages] = useState<TalkMsg[]>([]);
  // The same list for the steps that run one after another, so a step never works from an old copy.
  const msgs = useRef<TalkMsg[]>([]);
  const put = (next: TalkMsg[]) => { msgs.current = next; setMessages(next); };
  const [line, setLine] = useState<{ text: string; key: string } | null>(null);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const [captions, setCaptions] = useState(true);
  const [wrap, setWrap] = useState<Wrap | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  // Hands-free: the microphone opens by itself on the learner's turn. Off when they mute, or when it had to be closed.
  // The phone gives no loudness (or only a faint one), so the end of an answer cannot be noticed: the screen asks for a tap instead.
  const [noMeter, setNoMeter] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const auto = useRef(true);
  const setAuto = (on: boolean) => {
    auto.current = on;
    setHandsFree(on);
    if (!on) closeCallMic(); // nothing stays connected once the call no longer listens by itself
  };
  const live = useRef(true);
  const lock = useRef(false);
  const ended = useRef(false);
  // A take with nothing in it reopens the microphone once, not for ever.
  const misses = useRef(0);
  const onlyNoise = useRef(false);
  const startedAt = useRef(0);
  const [length, setLength] = useState(0);
  // How long the learner spoke, added up answer by answer.
  const spoken = useRef(0);

  // On an iPhone or iPad browser the call keeps one microphone connection, muted between turns (src/lib/callAudio.ts).
  const [ownRecorder] = useState(callRecorder);
  const mic = useMic(PRESET, { recorder: ownRecorder });
  const { meter } = mic;
  const listening = busy === 'listening';
  const seconds = meter.status.seconds;
  useMicHold(phase === 'talk'); // no Live Coach during the call, so it never records the other voice or the answers
  useEffect(() => () => {
    live.current = false;
    stopSpeaking();
    restCallMeter();
  }, []);

  // The length of the call, once a second.
  useEffect(() => {
    if (phase !== 'talk') return;
    const id = setInterval(() => setLength(Math.floor((Date.now() - startedAt.current) / 1000)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const going = () => live.current && !ended.current;
  // Which call this is. A step of a call that was ended never changes the next one ("Call again").
  const gen = useRef(0);
  const same = (g: number) => going() && gen.current === g;
  // An answer being written down, so "End call" can wait for it.
  const inflight = useRef<Promise<void> | null>(null);
  // The last time the screen was touched. A call nobody touches for a long time stops listening by itself.
  const touched = useRef(0);
  /** A take is not kept once it has been written down (or thrown away). */
  const release = (uri: string | null | undefined) => {
    if (Platform.OS === 'web' && uri?.startsWith('blob:')) { try { URL.revokeObjectURL(uri); } catch {} }
  };
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/learn'));

  /** Asks for the microphone while the tap that started the call is still fresh, without recording anything. */
  async function askForMic(): Promise<boolean> {
    try {
      if (Platform.OS !== 'web') return (await requestRecordingPermissionsAsync()).granted;
      if (isApplePhoneWeb()) { await openCallMic(); return true; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((x) => x.stop());
      return true;
    } catch {
      return false;
    }
  }

  /** The other person says one line, with the line as a caption. */
  async function sayLine(text: string, g: number) {
    if (!cast) return;
    const key = `call-${newId()}`;
    setLine({ text, key });
    setBusy('speaking');
    const how = await speakAndWait(key, text, target, cast.voice, () => same(g)).catch(() => 'silent' as const);
    // No voice could be played: the words must at least be readable.
    if (how === 'silent' && same(g)) setCaptions(true);
    if (same(g)) setBusy(null);
  }

  /** `fromTap`: "Start the call" was tapped here. Otherwise "Call" was tapped on the screen before, a moment ago. */
  async function start(fromTap: boolean) {
    if (lock.current || !cast) return;
    if (fromTap && !mayUse('call')) { router.push({ pathname: '/pro', params: { from: 'call' } }); return; }
    lock.current = true;
    try {
      if (fromTap) {
        wakeCallMeter(); // inside the tap, before anything is awaited
        // Nothing the person says goes to the AI before they agree.
        if (!(await ensureAiConsent(profile, patchProfile))) { restCallMeter(); return; }
        tap('medium');
      }
      setError('');
      if (!(await askForMic())) { restCallMeter(); setError(t('The call needs the microphone. Allow it and try again, or rehearse in text instead.')); return; }
      if (!live.current) return;
      ended.current = false;
      gen.current++;
      setNoMeter(false);
      touched.current = Date.now();
      misses.current = 0;
      spoken.current = 0;
      startedAt.current = Date.now();
      setLength(0);
      put([]);
      setLine(null);
      setHeard('');
      setWrap(null);
      setSavedId(null);
      setAuto(true);
      setPhase('talk');
      setBusy('connecting');
    } finally {
      lock.current = false;
    }
    const g = gen.current;
    try {
      // The first line is said by the other person. Nothing the learner said is in this request.
      const opener = await agentScene(base, level);
      if (!same(g)) return;
      put([{ id: newId(), role: 'coach', text: opener }]);
      await sayLine(opener, g);
      if (same(g)) yourTurn();
    } catch (e) {
      if (!same(g)) return;
      restCallMeter(); // nothing stays on while the call waits for another tap
      setBusy(null);
      setPhase('hello');
      setError(e instanceof FriendlyError ? e.message : t('The call could not start. Please try again.'));
    }
  }
  // "Call" was tapped on the brief a moment ago: the call starts. Any other way in waits for a tap here.
  const startRef = useRef(start);
  useEffect(() => { startRef.current = start; });
  useEffect(() => {
    if (takeCall() && hasApi && hasAiConsent(profile)) startRef.current(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The learner's turn: the microphone opens a moment after the other person stops talking. */
  function yourTurn(after = 150) {
    setTimeout(() => { if (going() && auto.current) listenRef.current(true); }, after);
  }

  /** What the learner said goes to the other person, who answers out loud. */
  async function answer(said: string, took: number) {
    const g = gen.current;
    const mine: TalkMsg = { id: newId(), role: 'me', text: said };
    const next = [...msgs.current, mine];
    put(next);
    // Counted with the line, so the time and the words in the report are about the same answers.
    spoken.current += took;
    setHeard(said);
    setBusy('thinking');
    setError('');
    // Nobody has touched the screen for a long time: the call stops listening by itself after this answer.
    const idle = Date.now() - touched.current > IDLE_MS;
    if (idle) setAuto(false);
    try {
      // The server reads the last lines only; the rest is not sent.
      const got = await agentChat(base, level, next.slice(-SENT).map((m) => ({ role: m.role, text: m.text })));
      if (!same(g)) return;
      put([...msgs.current.map((x) => (x.id === mine.id ? { ...mine, turn: got } : x)), { id: newId(), role: 'coach', text: got.reply }]);
      await sayLine(got.reply, g);
      if (!same(g)) return;
      if (idle && !auto.current) setError(t('Still there? Tap the microphone to go on.'));
      else yourTurn();
    } catch (e) {
      if (!same(g)) return;
      // The answer did not arrive: the unanswered line is taken back out, and they say it again with a tap.
      put(msgs.current.filter((x) => x.id !== mine.id));
      spoken.current -= took;
      setBusy(null);
      setAuto(false);
      setError(`${e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.')} ${t('Tap the microphone and say it again.')}`);
    }
  }

  async function listen(fromCall = false) {
    if (lock.current || !going() || (busy && !fromCall)) return;
    // The call never opens the microphone while the app is not in front.
    if (fromCall && AppState.currentState !== 'active') { setAuto(false); return; }
    if (!fromCall) { wakeCallMeter(); touched.current = Date.now(); setAuto(true); misses.current = 0; setError(''); }
    // A second tap while the mic is starting answers 'busy' and changes nothing.
    const r = await mic.start();
    if (!live.current) return;
    if (ended.current) { if (r === 'recording') await mic.stop(); return; }
    if (r === 'recording') {
      // The call was ended, or the app left, while it was starting: close it, send nothing.
      if (ended.current) { await mic.stop(); return; }
      if (!auto.current && fromCall) { await mic.stop(); return; }
      if (AppState.currentState !== 'active') { await mic.stop(); setAuto(false); return; }
      setBusy('listening');
      tap('medium');
    } else if (r === 'denied') { setAuto(false); setError(t('The call needs the microphone. Allow it and try again, or rehearse in text instead.')); }
    // Right after the voice a phone can refuse the microphone for a moment: the call tries once more.
    else if (r === 'failed' && fromCall && misses.current < 1) { misses.current++; yourTurn(600); }
    else if (r === 'failed') { setAuto(false); setError(t('Could not start the microphone. Tap it to try again.')); }
  }

  /** A take with nothing usable in it: the call listens once more, then waits for a tap. */
  function missed(message: string) {
    setBusy(null);
    setError(message);
    if (auto.current && misses.current < 1) { misses.current++; yourTurn(); } else setAuto(false);
  }

  /** The answer is over (silence, the time limit, or a tap): it is written down and sent. */
  async function done() {
    if (lock.current || !going()) return;
    lock.current = true;
    const g = gen.current;
    const free = () => { if (gen.current === g) lock.current = false; };
    const job = (async () => {
      try {
        const take = await mic.stop();
        if (!take || !same(g)) { release(take?.uri); return; }
        const { uri, duration } = take;
        if (!uri || duration < 1) { release(uri); missed(t('That was very short. Hold on a moment longer next time.')); return; }
        setBusy('hearing');
        const res = await transcribe(uri, target, true).finally(() => release(uri));
        if (!live.current || gen.current !== g) return;
        const said = res.text.trim();
        // The call was ended while this answer was being written down: it still counts in the report.
        if (ended.current) { if (countWords(said) >= 1) keep(said, res.duration ?? duration); return; }
        if (countWords(said) < 1) { missed(t('We could not hear enough speech. Try again a little closer to the mic.')); return; }
        misses.current = 0;
        free();
        await answer(said, res.duration ?? duration);
      } catch (e) {
        // One lost answer does not end the call: it listens once more, and says it must be repeated.
        // Not when the server asks to wait: then the next try is the person's tap.
        if (!same(g)) return;
        const why = e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.');
        if (e instanceof FriendlyError && e.code === 'rate_limited') { setBusy(null); setAuto(false); setError(why); }
        else missed(`${why} ${t('Please say that again.')}`);
      } finally {
        free();
      }
    })();
    inflight.current = job;
    await job;
    if (inflight.current === job) inflight.current = null;
  }

  /** A last answer that nobody replies to (the call was ended): it is kept for the report. */
  function keep(said: string, took: number) {
    put([...msgs.current, { id: newId(), role: 'me', text: said }]);
    spoken.current += took;
  }

  /** Closes the microphone and throws the take away: nothing is sent. */
  async function micOff(why: string) {
    if (lock.current) return;
    lock.current = true;
    try {
      release((await mic.stop())?.uri);
      if (!going()) return;
      setAuto(false);
      setBusy(null);
      setError(why);
    } finally { lock.current = false; }
  }

  /** The phone took the microphone away in the middle of an answer (Siri, a phone call, a headset). */
  async function lost() {
    if (lock.current) return;
    if (!onlyNoise.current) { done(); return; }
    lock.current = true;
    try { release((await mic.stop())?.uri); } finally { lock.current = false; }
    if (going()) missed(t('Please say that again.'));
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
    const turnState = newTurn(Date.now());
    let peak = 0;
    let gone = 0;
    let blind = 0;
    let read = false;
    let quiet = false;
    onlyNoise.current = false;
    const own = openCallMeter(mic.recorder);
    const id = setInterval(() => {
      let st;
      try { st = mic.recorder.getStatus(); } catch { if (++blind === 15) setNoMeter(true); return; }
      if (ownRecorder) {
        gone = st.isRecording ? 0 : gone + 1;
        if (gone >= 8) { clearInterval(id); onlyNoise.current = !spoke(turnState); lostRef.current(); return; }
      }
      // Whichever of the two meters hears more: one of them can stay at silence on some phones.
      const a = own?.read() ?? null;
      const b = st.metering ?? null;
      const db = a == null ? b : b == null ? a : Math.max(a, b);
      // No loudness reported (or no meter is running): this turn ends with a tap.
      if (db == null || db <= -159) { if (++blind === 15) setNoMeter(true); return; }
      // What was learned on one turn holds on the next, so a phone with no loudness is asked for the tap from
      // the first moment. The first real reading takes it back.
      if (!read) { read = true; setNoMeter(false); }
      blind = 0;
      const lv = levelOf(db);
      peak = Math.max(peak, lv);
      const heardNow = hear(turnState, lv, Date.now());
      onlyNoise.current = !spoke(turnState);
      if (heardNow === 'done') { clearInterval(id); doneRef.current(); }
      // Real silence for a long while: the microphone is closed and nothing is sent. A faint sound may be
      // a quiet voice, so then it stays on for the tap (or the time limit).
      else if (heardNow === 'nothing' && peak >= 0.14) { if (!quiet) { quiet = true; setNoMeter(true); } }
      else if (heardNow === 'nothing') { clearInterval(id); micOffRef.current(t('I did not hear you, so the microphone is off. Tap it when you are ready.')); }
    }, 200);
    return () => { clearInterval(id); own?.close(); };
  }, [listening, handsFree, mic.recorder, ownRecorder, t]);

  // Leaving the app while it listens closes the microphone. That take is thrown away: nothing is sent, and
  // nobody answers an empty room. The person taps the microphone again when they are back.
  useEffect(() => {
    if (!listening) return;
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'active' || lock.current) return;
      lock.current = true;
      try {
        release((await mic.stop())?.uri);
        if (going()) { setAuto(false); setBusy(null); setError(t('The microphone was turned off while you were away. Tap it to go on.')); }
      } finally { lock.current = false; }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, t]);

  // An answer that reaches the time limit ends by itself, and is handled like one ended with a tap.
  useEffect(() => {
    if (listening && seconds >= MAX_SEC) {
      if (handsFree && onlyNoise.current) micOff(t('I did not hear you, so the microphone is off. Tap it when you are ready.'));
      else done();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, listening]);

  /** Mute closes the microphone and keeps it closed until it is tapped again. */
  function mute() {
    tap();
    touched.current = Date.now();
    if (handsFree) {
      setAuto(false);
      if (listening) micOff('');
    } else if (!busy) listen();
    else { setAuto(true); setError(''); }
  }

  async function makeReport() {
    setError('');
    setReporting(true);
    try {
      const all = msgs.current;
      const w = await agentWrap(base, level, all.slice(-SENT).map((m) => ({ role: m.role, text: m.text })));
      // The call counts like any practice: words, streak, and the mistakes to review. It is saved even if the
      // screen was left while the report was being made.
      const session = talkSession(all, w, savedLevel ? level : null, target, variety, spoken.current);
      addSession(session);
      if (!live.current) return;
      setSavedId(session.id);
      setWrap(w);
      setPhase('report');
      tap('success');
    } catch (e) {
      if (live.current) setError(e instanceof FriendlyError ? e.message : t('The report could not be made. Please try again.'));
    } finally {
      if (live.current) setReporting(false);
    }
  }

  /**
   * End call: the other person stops at once and nobody answers any more. What the learner was saying when
   * they ended it (or what was still being written down) is their last answer, and is kept for the report.
   */
  async function end() {
    if (ended.current) return;
    ended.current = true;
    const g = gen.current;
    tap('medium');
    stopSpeaking();
    mic.cancel();
    restCallMeter();
    setLength(Math.floor((Date.now() - startedAt.current) / 1000));
    setBusy(null);
    setPhase('ending');
    setReporting(true);
    if (!lock.current && mic.live()) {
      lock.current = true;
      try {
        const take = await mic.stop();
        // A take with no voice in it is never sent.
        if (take?.uri && take.duration >= 1 && !onlyNoise.current) {
          const res = await transcribe(take.uri, target, true).finally(() => release(take.uri));
          const said = res.text.trim();
          if (live.current && gen.current === g && countWords(said) >= 1) keep(said, res.duration ?? take.duration);
        } else release(take?.uri);
      } catch {
        // The last words could not be written down: the report is made from the rest.
      } finally { if (gen.current === g) lock.current = false; }
    }
    await inflight.current?.catch(() => {});
    if (!live.current || gen.current !== g) return;
    if (!msgs.current.some((m) => m.role === 'me')) return leave();
    makeReport();
  }

  const fixes: Fix[] = useMemo(() => messages.flatMap((m) => (m.role === 'me' && m.turn?.correction ? [m.turn.correction] : [])), [messages]);
  const stats = useMemo(() => {
    const mine = messages.filter((m) => m.role === 'me');
    return { callSec: length, spokeSec: Math.round(spoken.current), words: mine.reduce((n, m) => n + countWords(m.text), 0), turns: mine.length, partial: messages.length > SENT };
    // `length` is set when the call ends, after the last answer was counted.
  }, [messages, length]);

  const mood: CallMood = busy === 'speaking' ? 'speaking' : listening ? 'listening' : busy === 'thinking' || busy === 'hearing' || busy === 'connecting' ? 'thinking' : 'idle';
  // The picture takes what the header, the words under it and the buttons leave free.
  const frame = Math.max(150, Math.min(width - 40, 420, height - insets.top - insets.bottom - (ownRecorder && phase === 'hello' ? 460 : 390)));
  const who = cast?.name || '';

  if (!cast) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: DARK[1], padding: 24 }]}>
        <T w="bold" size={18} color={colors.white} style={{ textAlign: 'center' }}>{t('This rehearsal was not found.')}</T>
        <Button label={t('Back')} variant="secondary" onPress={leave} style={{ marginTop: 16, alignSelf: 'stretch' }} />
      </View>
    );
  }

  if (phase === 'report' && wrap) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[styles.thumb, { backgroundColor: room[0] }]}>
              {face && look ? <View style={{ marginTop: 6 }}><face.CallCharacter look={look} gender={gender} size={62} reduced /></View> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="extrabold" size={20} numberOfLines={2} content={!!cast.custom}>{cast.title}</T>
              <T size={13} color={colors.inkSoft} content={!!cast.custom}>{t('Call with {name} ended', { name: who })} · {t('AI')}</T>
            </View>
            <Pressable onPress={leave} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Close')} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>
          <RehearsalReport
            wrap={wrap}
            fixes={fixes}
            stats={stats}
            target={target}
            voiceReady={voiceReady}
            savedId={savedId}
            onFullReport={() => router.push(`/session/${savedId}`)}
            onDrill={() => router.push({ pathname: '/drill', params: { session: savedId as string } })}
            onAgain={() => start(true)}
            againLabel={t('Call again')}
          />
        </ScrollView>
      </View>
    );
  }

  const status = phase === 'ending' ? t('Making your report...')
    : busy === 'connecting' ? t('Calling {name}...', { name: who })
    : listening ? t(handsFree && !noMeter ? 'Listening. I answer when you stop talking.' : 'Listening. Tap the microphone when you are done.')
    : busy === 'hearing' ? t('Got it...')
    : busy === 'thinking' ? t('{name} is thinking...', { name: who })
    : busy === 'speaking' ? t('{name} is talking...', { name: who })
    : phase === 'talk' ? t(handsFree ? 'Your turn' : 'Microphone off. Tap it to talk.')
    : '';

  return (
    <LinearGradient colors={DARK} style={styles.fill}>
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => (phase === 'talk' ? end() : leave())} hitSlop={10} accessibilityRole="button" accessibilityLabel={t(phase === 'talk' ? 'End call' : 'Back')} style={styles.topBtn}>
          <Ionicons name="chevron-down" size={22} color={colors.white} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
            <T w="bold" size={17} color={colors.white} numberOfLines={1} style={{ flexShrink: 1 }} content={!!cast.custom}>{who}</T>
            <View style={styles.ai}><T w="bold" size={10} color={colors.white}>{t('AI')}</T></View>
          </View>
          {cast.role ? <T size={12} color="rgba(255,255,255,0.7)" numberOfLines={1} content={!!cast.custom}>{cast.role}</T> : null}
        </View>
        <View style={[styles.topBtn, { backgroundColor: 'transparent' }]}>
          {phase === 'talk' ? <T w="semibold" size={13} color="rgba(255,255,255,0.85)">{fmtTime(length)}</T> : null}
        </View>
      </View>

      <View style={[styles.fill, styles.center, { paddingHorizontal: 20 }]}>
        <LinearGradient colors={room} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[styles.frame, { width: frame, height: frame }]}>
          <View style={[styles.glow, { width: frame * 0.86, height: frame * 0.86, borderRadius: frame }]} />
          {face && look ? <face.CallCharacter look={look} gender={gender} mood={mood} line={line?.text} lineKey={line?.key} size={frame * 0.84} reduced={reduced} /> : null}
          {phase === 'talk' ? (
            <Pressable
              onPress={() => { touched.current = Date.now(); if (listening) done(); else if (!busy) listen(); }}
              disabled={!listening && !!busy}
              accessibilityRole="button"
              accessibilityLabel={t(listening ? 'Done talking' : 'Turn the microphone on')}
              accessibilityState={{ selected: listening }}
              style={[styles.self, listening && styles.selfOn, (listening || (!handsFree && !busy)) && { width: 92 }]}
            >
              {listening ? <Animated.View style={[styles.selfPulse, { width: 92 }, { transform: [{ scale: grow(meter.level, 0.5) }] }]} /> : null}
              <Ionicons name={listening ? 'mic' : handsFree ? 'mic-outline' : 'mic-off'} size={22} color={colors.white} />
              <T w="semibold" size={10} color={colors.white} style={{ marginTop: 2, textAlign: 'center' }} numberOfLines={2}>{t(listening ? (handsFree && !noMeter ? 'Listening' : 'Tap when done') : !handsFree && !busy ? 'Tap to talk' : 'You')}</T>
            </Pressable>
          ) : null}
        </LinearGradient>

        <View style={styles.status} accessibilityLiveRegion="polite">
          {busy === 'connecting' || busy === 'thinking' || busy === 'hearing' || phase === 'ending' ? <ActivityIndicator size="small" color={colors.white} /> : listening ? <View style={styles.dot} /> : null}
          <T w="semibold" size={14} color={colors.white}>{status}</T>
        </View>

        {phase === 'hello' ? (
          <View style={{ alignSelf: 'stretch', alignItems: 'center', marginTop: 6 }}>
            <T w="extrabold" size={20} color={colors.white} style={{ textAlign: 'center' }} numberOfLines={2} content={!!cast.custom}>{cast.title}</T>
            <T size={13} color="rgba(255,255,255,0.78)" style={{ textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
              {t('A call like a real one: you just talk. After you start, the microphone opens on your turn and closes when you stop talking. The screen always shows when it is on.')}
            </T>
            {ownRecorder ? (
              <T size={12} color="rgba(255,255,255,0.78)" style={{ textAlign: 'center', marginTop: 6, lineHeight: 18 }}>
                {t('Your phone shows its microphone sign during the whole call, but you are only heard on your turn.')}
              </T>
            ) : null}
          </View>
        ) : captions && phase === 'talk' ? (
          <View style={{ alignSelf: 'stretch', minHeight: 66, marginTop: 4 }}>
            {line && busy !== 'connecting' ? <T size={15} color={colors.white} style={{ textAlign: 'center', lineHeight: 22 }} numberOfLines={3} content>{line.text}</T> : null}
            {heard && (busy === 'thinking' || listening) ? <T size={12} color="rgba(255,255,255,0.62)" style={{ textAlign: 'center', marginTop: 6 }} numberOfLines={2} content>{t('You')}: {heard}</T> : null}
          </View>
        ) : null}
        {error ? <T size={13} color="#FFD3DC" style={{ textAlign: 'center', marginTop: 8 }} numberOfLines={4} accessibilityLiveRegion="polite">{error}</T> : null}
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]}>
        {phase === 'hello' ? (
          <View style={{ alignSelf: 'stretch', paddingHorizontal: 20 }}>
            {hasApi ? (
              <Pressable onPress={() => start(true)} accessibilityRole="button" style={({ pressed }) => [styles.startBtn, { opacity: pressed ? 0.9 : 1 }]}>
                <Ionicons name="call" size={20} color={colors.white} />
                <T w="bold" size={16} color={colors.white}>{t('Start the call')}</T>
              </Pressable>
            ) : <T size={14} color={colors.white} style={{ textAlign: 'center' }}>{t('The AI coach is not connected in this build.')}</T>}
          </View>
        ) : phase === 'ending' ? (
          <View style={{ alignSelf: 'stretch', paddingHorizontal: 20, gap: 10 }}>
            {!reporting ? (
              <>
                <Button label={t('Try again')} icon="refresh" onPress={makeReport} />
                <Button label={t('Leave without the report')} variant="secondary" onPress={leave} />
              </>
            ) : null}
          </View>
        ) : (
          <View style={styles.controls}>
            <Round icon={handsFree ? 'mic' : 'mic-off'} label={t(handsFree ? 'Mute' : 'Unmute')} on={!handsFree} onPress={mute} />
            <Pressable onPress={end} accessibilityRole="button" accessibilityLabel={t('End call')} style={({ pressed }) => [styles.endBtn, { opacity: pressed ? 0.88 : 1 }]}>
              <Ionicons name="call" size={30} color={colors.white} style={{ transform: [{ rotate: '135deg' }] }} />
            </Pressable>
            <Round icon="chatbox-ellipses" label={t('Captions')} on={captions} onPress={() => { tap(); touched.current = Date.now(); setCaptions((c) => !c); }} />
          </View>
        )}
      </View>
    </LinearGradient>
  );
}

function Round({ icon, label, on, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ alignItems: 'center', width: 76 }}>
      <View style={[styles.round, on && { backgroundColor: colors.white }]}>
        <Ionicons name={icon} size={24} color={on ? DARK[1] : colors.white} />
      </View>
      <T size={11} color="rgba(255,255,255,0.8)" style={{ marginTop: 5 }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
}

const DARK: [string, string] = ['#232849', '#0D0F1F'];
/** The wall behind the person until their drawing has loaded. */
const WALL: [string, string] = ['#C9D4F2', '#8E9DD6'];

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  topBtn: { width: 48, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  frame: { borderRadius: 34, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  glow: { position: 'absolute', top: '6%', backgroundColor: 'rgba(255,255,255,0.38)' },
  self: { position: 'absolute', end: 10, bottom: 10, width: 62, height: 62, borderRadius: 18, backgroundColor: 'rgba(20,23,44,0.78)', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)' },
  selfOn: { backgroundColor: colors.brand, borderColor: colors.white },
  selfPulse: { position: 'absolute', width: 62, height: 62, borderRadius: 18, backgroundColor: 'rgba(236,45,94,0.4)' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, minHeight: 24 },
  ai: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.22)' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5A7E' },
  bottom: { alignItems: 'center', paddingTop: 8 },
  controls: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 22 },
  round: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  endBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#E5383B', alignItems: 'center', justifyContent: 'center' },
  startBtn: { height: 56, borderRadius: radius.pill, backgroundColor: '#15803D', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  thumb: { width: 60, height: 60, borderRadius: 18, overflow: 'hidden', alignItems: 'center' },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
});
