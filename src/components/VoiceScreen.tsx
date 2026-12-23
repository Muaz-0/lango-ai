// "Teach Lango your voice": the one-time voice setup, and the page where the voiceprint is checked, turned
// off or deleted. Nothing here runs by itself: the notice, the microphone and every request follow a tap.
//
// The setup is one recording that rests between sentences (see src/lib/voiceEnroll.ts). While it runs, only
// Animated values change; the screen itself redraws when a sentence starts or ends.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RecordingPresets } from 'expo-audio';
import { File } from 'expo-file-system';
import { useFocusEffect, useRouter } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { Button, Card, Chip, Header, Screen, T, fmtDate, tap } from '@/components/ui';
import { FriendlyError, getHealth, hasApi, neverArrived, voiceCheck, voiceEnroll } from '@/lib/api';
import { PRIVACY_URL } from '@/lib/consent';
import { langInText } from '@/lib/i18n';
import { grow, levelOf } from '@/lib/recorderMeter';
import { useStore } from '@/lib/store';
import { targetName } from '@/lib/target';
import { colors, radius } from '@/lib/theme';
import { useMic } from '@/lib/useMic';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useT } from '@/lib/useT';
import { PHRASES, nextPhrase, resume, ringOf, startEnroll, tick, type Enroll, type EnrollPhase } from '@/lib/voiceEnroll';
import type { VoiceId } from '@/lib/voiceId';

// The same sound as every short take in Lango: one channel, small enough to upload in a moment.
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };
const RING = 208;
const STROKE = 10;
const R = (RING - STROKE) / 2;
const C = 2 * Math.PI * R;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
// The check after setup. The service needs about ten seconds of one voice before its score means anything
// (see minMatchSec in api/_lib/voiceprint.js), so the check listens for fifteen.
const CHECK_MAX_SEC = 15;
const CHECK_MIN_SEC = 11;
/** A recorder that should be running but has recorded nothing new for this long was stopped by the phone. */
const STALLED_MS = 3000;
/** Waiting for a tap with the recorder resting: after this long the setup ends, so the microphone is not held open. */
const IDLE_MS = 60000;

type View_ = 'manage' | 'intro' | 'ready' | 'listen' | 'making' | 'check';
/** What the listening screen shows. `armed` is false while the recorder rests before the next sentence. */
type Listen = { phase: EnrollPhase; index: number; armed: boolean };
type Check = 'idle' | 'recording' | 'checking' | 'yes' | 'no';

/** A recording that was only needed for one upload is removed from the phone straight away. */
function discard(uri: string | null | undefined) {
  if (!uri) return;
  try {
    if (Platform.OS === 'web') URL.revokeObjectURL(uri);
    else new File(uri).delete();
  } catch {}
}

export default function VoiceScreen() {
  const router = useRouter();
  const { t } = useT();
  const { profile, patchProfile } = useStore();
  const { target } = usePracticeLanguage();
  const voice = profile?.voiceId ?? null;
  const [view, setView] = useState<View_>(voice ? 'manage' : 'intro');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [listen, setListen] = useState<Listen>({ phase: 'room', index: 0, armed: true });
  const [check, setCheck] = useState<Check>('idle');
  const [score, setScore] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  // When the learner agreed to the notice in this visit. Saved with the voiceprint, never before one exists.
  const agreedAt = useRef(voice?.consentAt ?? 0);

  const mic = useMic(PRESET);
  const [ring] = useState(() => new Animated.Value(0));
  const enroll = useRef<Enroll>(startEnroll());
  // Whether the recorder is meant to be running, as the readings see it (the same as `listen.armed`).
  const armedNow = useRef(true);
  const show = (l: Listen) => { armedNow.current = l.armed; setListen(l); };
  const lastMs = useRef(0);
  // Clock time of the last reading that showed new sound, and the ring's last target.
  const movedAt = useRef(0);
  const ringAt = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The finished setup clip, kept only until it has been sent (so a dropped connection does not mean reading again).
  const unsent = useRef<string | null>(null);
  const [canResend, setCanResend] = useState(false);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const alive = useRef(true);
  const phrases = PHRASES[target] || PHRASES.en;

  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };
  const clearAll = useCallback(() => {
    if (poll.current) clearInterval(poll.current);
    poll.current = null;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
  }, []);
  /** Moves the ring, only when its target changed (in silence nothing is animated). */
  const fill = (to: number) => {
    if (to === ringAt.current) return;
    ringAt.current = to;
    Animated.timing(ring, { toValue: to, duration: 120, easing: Easing.linear, useNativeDriver: false }).start();
  };
  const dropUnsent = () => {
    discard(unsent.current);
    unsent.current = null;
  };

  /** Ends whatever is being recorded and throws it away. */
  const abandon = useCallback(async () => {
    clearAll();
    mic.cancel();
    const take = mic.live() ? await mic.stop() : null;
    discard(take?.uri);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearAll]);

  // Leaving by any route (the header, the phone's back button, the browser's): the take ends while the
  // recorder still exists, and nothing recorded stays behind.
  useFocusEffect(useCallback(() => () => { abandon().catch(() => {}); }, [abandon]));
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abandon().catch(() => {});
      dropUnsent();
      // On the web a recorder stopped by the screen closing reports its file a moment later.
      if (Platform.OS === 'web') setTimeout(() => { try { discard(mic.recorder.uri); } catch {} }, 1500);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abandon]);

  // Leaving Lango in the middle of the setup or the check ends the recording. A half-read setup cannot
  // become a voiceprint, so it starts again from the first sentence.
  const viewNow = useRef(view);
  useEffect(() => { viewNow.current = view; }, [view]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' || !mic.live()) return;
      const wasCheck = viewNow.current === 'check';
      abandon().then(() => {
        if (!alive.current) return;
        if (wasCheck) setCheck('idle');
        else setView('ready');
        setNote(t('The recording stopped because Lango was closed. Start again when you are ready.'));
      });
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abandon, t]);

  /* ------------------------------------------------------------ setup */

  /** "I agree": nothing has been recorded or sent yet. Only asks the server whether voice recognition is set up. */
  async function agree() {
    setNote('');
    if (!hasApi) return setNote(t('Voice recognition needs the AI coach, which is not connected in this build.'));
    setBusy(true);
    const h = await getHealth();
    setBusy(false);
    if (!alive.current) return;
    if (!h) return setNote(t('No connection to the coach. Check your internet and try again.'));
    if (!h.voiceId) return setNote(t('Voice recognition is not set up on this server yet.'));
    agreedAt.current = Date.now();
    setView('ready');
  }

  function pauseRecorder() {
    try { mic.recorder.pause(); } catch {}
  }
  function resumeRecorder() {
    movedAt.current = Date.now();
    try { mic.recorder.record(); } catch {}
  }
  /** The recorder rests until a tap. If no tap comes, the setup ends by itself and the microphone is let go. */
  function waitForTap() {
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => {
      abandon().then(() => {
        if (!alive.current) return;
        setView('ready');
        setNote(t('The setup stopped because nothing happened for a minute. Start again when you are ready.'));
      });
    }, IDLE_MS);
  }

  /** One reading of the recorder, ten times a second. The screen is redrawn only when the sentence changes state. */
  function read() {
    let st;
    try { st = mic.recorder.getStatus(); } catch { return; }
    const before = enroll.current;
    const running = before.phase === 'room' || (before.phase === 'say' && armedNow.current);
    if (!running) return;
    const ms = st.durationMillis || 0;
    const dt = Math.max(0, Math.min(400, ms - lastMs.current));
    if (!st.isRecording || dt === 0) {
      // The recorder should be running. If it has recorded nothing new for a while, the phone took the
      // microphone away (a call, another app): say so instead of showing "Say it now" for ever.
      if (Date.now() - movedAt.current > STALLED_MS) {
        enroll.current = { ...before, phase: 'missed' };
        setNote(t('The microphone stopped. Tap to try this sentence again.'));
        onPhase(enroll.current);
      }
      return;
    }
    movedAt.current = Date.now();
    lastMs.current = ms;
    // The recorder's own clock decides when the clip is full, even if a reading was late.
    const now = tick({ ...before, totalMs: Math.max(before.totalMs, ms - dt) }, levelOf(st.metering), dt);
    enroll.current = now;
    fill(ringOf(now));
    if (now.phase !== before.phase) onPhase(now);
  }

  function onPhase(s: Enroll) {
    if (s.phase === 'say') return show({ phase: 'say', index: s.index, armed: true });
    if (s.phase === 'noisy' || s.phase === 'missed') {
      pauseRecorder();
      waitForTap();
      return show({ phase: s.phase, index: s.index, armed: false });
    }
    if (s.phase === 'heard') {
      pauseRecorder();
      tap('success');
      show({ phase: 'heard', index: s.index, armed: false });
      // A moment to see the tick, then the next sentence to read, then the recorder listens again.
      later(() => {
        const n = nextPhrase(enroll.current);
        enroll.current = n;
        if (n.phase !== 'say') return onPhase(n);
        show({ phase: 'say', index: n.index, armed: false });
        later(() => { resumeRecorder(); show({ phase: 'say', index: n.index, armed: true }); }, 1100);
      }, 750);
      return;
    }
    if (s.phase === 'done') return void finish();
    if (s.phase === 'restart') {
      abandon().then(() => {
        if (!alive.current) return;
        setView('ready');
        setNote(t('That took a little too long. Start again and read each sentence as soon as it appears.'));
      });
    }
  }

  /** "Try again" after a missed sentence, or "Continue anyway" in a loud room. */
  function carryOn() {
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
    setNote('');
    const n = resume(enroll.current);
    enroll.current = n;
    if (n.phase !== 'say') return onPhase(n);
    resumeRecorder();
    show({ phase: 'say', index: n.index, armed: true });
  }

  async function begin() {
    setNote('');
    dropUnsent();
    setCanResend(false);
    ring.setValue(0);
    ringAt.current = 0;
    enroll.current = startEnroll(phrases.length);
    lastMs.current = 0;
    show({ phase: 'room', index: 0, armed: true });
    setView('listen');
    // The learner agreed on the notice before this button existed, so the microphone needs no second question.
    const r = await mic.start();
    if (!alive.current) return;
    if (r !== 'recording') {
      setView('ready');
      if (r === 'denied') setNote(t('Lango needs microphone access to hear you practice.'));
      else if (r === 'failed') setNote(t(Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.'));
      return;
    }
    movedAt.current = Date.now();
    poll.current = setInterval(read, 100);
  }

  async function cancelSetup() {
    await abandon();
    if (!alive.current) return;
    setNote('');
    setView(voice ? 'manage' : 'ready');
  }

  /** Every sentence is in: the clip goes up once, the sealed voiceprint comes back, and the clip is removed. */
  async function finish() {
    clearAll();
    setView('making');
    const take = await mic.stop();
    if (!alive.current) return discard(take?.uri);
    if (!take?.uri) {
      setView('ready');
      return setNote(t('The recording did not save. Please try again.'));
    }
    unsent.current = take.uri;
    await send();
  }

  /** Sends the finished clip. Also "Send again", after a connection that dropped before the clip arrived. */
  async function send() {
    const uri = unsent.current;
    if (!uri) return;
    setNote('');
    setCanResend(false);
    setView('making');
    try {
      const made = await voiceEnroll(uri, () => alive.current);
      if (!alive.current) return;
      dropUnsent();
      const next: VoiceId = { token: made.voiceprint, model: made.model, consentAt: agreedAt.current || Date.now(), at: Date.now(), on: true };
      patchProfile({ voiceId: next });
      tap('success');
      setCheck('idle');
      setScore(null);
      setView('check');
    } catch (e) {
      if (!alive.current) return;
      // Only a request that never reached the server is offered again: nothing was made or billed for it.
      if (neverArrived(e)) setCanResend(true);
      else dropUnsent();
      setView('ready');
      setNote(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
    }
  }

  /* ------------------------------------------------------------ the check */

  async function startCheck() {
    setNote('');
    setScore(null);
    const r = await mic.start();
    if (!alive.current) return;
    if (r === 'recording') setCheck('recording');
    else if (r === 'denied') setNote(t('Lango needs microphone access to hear you practice.'));
    else if (r === 'failed') setNote(t(Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.'));
  }

  /** Ends the check recording, by the stop button or by the time limit, and asks whether it is the learner. */
  async function endCheck() {
    if (!mic.live()) return;
    const take = await mic.stop();
    if (!alive.current) return discard(take?.uri);
    const token = profile?.voiceId?.token;
    if (!take?.uri || !token) {
      setCheck('idle');
      return setNote(t('The recording did not save. Please try again.'));
    }
    if (take.duration < CHECK_MIN_SEC) {
      discard(take.uri);
      setCheck('idle');
      return setNote(t('That was too short to compare. Keep talking until the countdown ends.'));
    }
    setCheck('checking');
    try {
      const sp = await voiceCheck(take.uri, token, () => alive.current);
      if (!alive.current) return;
      if (!sp.matched && sp.short) {
        // Too little speech in the clip (long pauses): no verdict is better than a wrong one.
        setCheck('idle');
        return setNote(t('Lango heard too little speech to compare. Try again and keep talking until the countdown ends.'));
      }
      setScore(sp.confidence);
      if (sp.matched) {
        tap('success');
        patchProfile((p) => (p.voiceId ? { voiceId: { ...p.voiceId, checkedAt: Date.now(), confidence: sp.confidence } } : {}));
      }
      setCheck(sp.matched ? 'yes' : 'no');
    } catch (e) {
      if (!alive.current) return;
      setCheck('idle');
      setNote(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      discard(take.uri);
    }
  }

  // The check ends by itself after a few seconds, exactly like a tap on stop.
  const checkSec = mic.meter.status.seconds;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (check === 'recording' && mic.recording && checkSec >= CHECK_MAX_SEC) endCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkSec, check, mic.recording]);

  /* ------------------------------------------------------------ pages */

  if (!profile) return null;
  const done = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
  const back = async () => {
    await abandon();
    done();
  };
  const noteLine = note ? (
    <View style={styles.note} accessibilityLiveRegion="polite">
      <Ionicons name="information-circle" size={18} color={colors.grammar} />
      <T size={14} style={{ flex: 1 }}>{note}</T>
    </View>
  ) : null;

  let body: React.ReactNode;
  if (view === 'intro') {
    body = (
      <>
        <Badge icon="finger-print" />
        <T w="bold" size={24} style={styles.title} accessibilityRole="header">{t('Teach Lango your voice')}</T>
        <T size={15} color={colors.inkSoft} style={styles.lead}>{t('Read five short sentences once. After that, Lango can tell your voice from other people in a recording and coach only what you said.')}</T>
        <Card style={{ marginTop: 18 }}>
          <Fact icon="cloud-upload-outline" text={t('Your voice sample goes to PyannoteAI, a voice recognition service, which makes a voiceprint from it. PyannoteAI says it deletes uploaded audio within 48 hours and does not use it for training.')} />
          <Fact icon="phone-portrait-outline" text={t('The voiceprint is kept on this device only, sealed so that only Lango can use it. Lango keeps no copy on its servers, and the voice sample is not saved.')} />
          <Fact icon="people-outline" text={t('While voice recognition is on, each new recording also goes to PyannoteAI so the voices can be told apart. Tell other people before you record them.')} />
          <Fact icon="trash-outline" text={t('You can turn it off or delete your voiceprint on this page at any time.')} last />
        </Card>
        <Pressable onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} style={styles.link} accessibilityRole="link">
          <T w="semibold" size={13} color={colors.brand}>{t('Privacy policy')}</T>
        </Pressable>
        {noteLine}
        <Button label={t('I agree, continue')} icon="checkmark" onPress={agree} loading={busy} style={{ marginTop: 8 }} />
        <Button label={t('Not now')} variant="ghost" onPress={done} style={{ marginTop: 4 }} />
      </>
    );
  } else if (view === 'ready') {
    body = (
      <>
        <Badge icon="mic" />
        <T w="bold" size={24} style={styles.title} accessibilityRole="header">{t('Find a quiet place')}</T>
        <T size={15} color={colors.inkSoft} style={styles.lead}>{t('You will read five short sentences in {language}. It takes about half a minute.', { language: langInText(targetName(target)) })}</T>
        <Card style={{ marginTop: 18 }}>
          <Fact icon="volume-mute-outline" text={t('Be alone and turn off music or the TV. Only your voice should be heard.')} />
          <Fact icon="phone-portrait-outline" text={t('Hold the phone the way you normally do when you record.')} />
          <Fact icon="chatbubble-ellipses-outline" text={t('Read each sentence aloud when it appears. Lango moves on by itself when it has heard you.')} last />
        </Card>
        {noteLine}
        {canResend ? <Button label={t('Send again')} icon="cloud-upload" onPress={send} style={{ marginTop: 18 }} /> : null}
        <Button label={t(canResend ? 'Read the sentences again' : 'Start')} icon="mic" variant={canResend ? 'secondary' : 'primary'} onPress={begin} style={{ marginTop: canResend ? 10 : 18 }} />
        <Button label={t('Not now')} variant="ghost" onPress={done} style={{ marginTop: 4 }} />
      </>
    );
  } else if (view === 'listen') {
    const { phase, index, armed } = listen;
    const status =
      phase === 'room' ? t('Listening to your room...')
      : phase === 'noisy' ? t('It is a little noisy here. A quieter place gives a better voiceprint.')
      : phase === 'missed' ? (note || t('I did not hear that sentence.'))
      : phase === 'heard' ? t('Got it')
      : armed ? t('Say it now') : t('Get ready');
    // "On" only while the recorder itself says it is recording, not merely because it was asked to.
    const listening = mic.recording && mic.meter.status.isRecording && armed && (phase === 'say' || phase === 'room');
    body = (
      <>
        <T w="semibold" size={13} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('Sentence {n} of {total}', { n: Math.min(index + 1, phrases.length), total: phrases.length })}</T>
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {phrases.map((_, i) => {
            const ok = i < index || (i === index && phase === 'heard');
            return <View key={i} style={[styles.dot, ok ? styles.dotDone : i === index ? styles.dotNow : null]}>{ok ? <Ionicons name="checkmark" size={12} color={colors.white} /> : null}</View>;
          })}
        </View>
        <View style={styles.phraseBox}>
          {phase === 'room' ? (
            <T size={16} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('Stay quiet for a second.')}</T>
          ) : (
            <T w="bold" size={22} content style={{ textAlign: 'center', lineHeight: 32 }} accessibilityLiveRegion="polite">{phrases[Math.min(index, phrases.length - 1)]}</T>
          )}
        </View>
        <View style={styles.ringBox}>
          <Svg width={RING} height={RING} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={RING / 2} cy={RING / 2} r={R} stroke={colors.line} strokeWidth={STROKE} fill="none" />
            <AnimatedCircle cx={RING / 2} cy={RING / 2} r={R} stroke={colors.brand} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${C} ${C}`} strokeDashoffset={ring.interpolate({ inputRange: [0, 1], outputRange: [C, 0] })} />
          </Svg>
          {/* Only this halo follows the loudness. */}
          <Animated.View style={[styles.halo, { opacity: listening ? 1 : 0, transform: [{ scale: grow(mic.meter.level, 0.45) }] }]} />
          <View style={[styles.core, phase === 'heard' ? { backgroundColor: colors.good } : !listening ? { backgroundColor: colors.inkFaint } : null]}>
            <Ionicons name={phase === 'heard' ? 'checkmark' : listening ? 'mic' : 'pause'} size={38} color={colors.white} />
          </View>
        </View>
        <T w="semibold" size={16} style={{ textAlign: 'center', marginTop: 16, minHeight: 24 }} accessibilityLiveRegion="polite">{status}</T>
        {phase === 'missed' ? <Button label={t('Try this sentence again')} icon="refresh" onPress={carryOn} style={{ marginTop: 12 }} /> : null}
        {phase === 'noisy' ? <Button label={t('Continue anyway')} onPress={carryOn} style={{ marginTop: 12 }} /> : null}
        <T size={12} color={colors.inkFaint} style={{ textAlign: 'center', marginTop: 12 }}>{t(listening ? 'The microphone is on.' : 'The microphone is resting.')}</T>
        <Button label={t('Cancel')} variant="ghost" onPress={cancelSetup} style={{ marginTop: 4 }} />
      </>
    );
  } else if (view === 'making') {
    body = (
      <View style={{ alignItems: 'center', paddingTop: 60 }} accessibilityLiveRegion="polite">
        <ActivityIndicator size="large" color={colors.brand} />
        <T w="bold" size={20} style={{ marginTop: 20, textAlign: 'center' }}>{t('Creating your voiceprint...')}</T>
        <T size={14} color={colors.inkSoft} style={{ marginTop: 6, textAlign: 'center' }}>{t('This usually takes a few seconds. Keep Lango open.')}</T>
      </View>
    );
  } else if (view === 'check') {
    const recording = check === 'recording' && mic.recording;
    body = (
      <>
        {check === 'yes' ? (
          <>
            <Badge icon="checkmark" color={colors.good} />
            <T w="bold" size={26} style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">{t("That's you.")}</T>
            <T size={15} color={colors.inkSoft} style={styles.lead}>
              {score != null ? `${t('Match: {n} out of 100.', { n: score })} ` : ''}{t('From now on, Lango coaches only your voice in a recording with other people.')}
            </T>
            <Button label={t('Done')} icon="checkmark" onPress={done} style={{ marginTop: 24 }} />
            <Button label={t('Check again')} variant="ghost" onPress={() => setCheck('idle')} style={{ marginTop: 4 }} />
          </>
        ) : check === 'no' ? (
          <>
            <Badge icon="help" color={colors.filler} />
            <T w="bold" size={22} style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">{t('Lango is not sure that was you.')}</T>
            <T size={15} color={colors.inkSoft} style={styles.lead}>
              {score != null ? `${t('Match: {n} out of 100.', { n: score })} ` : ''}{t('This can happen in a noisy place or with a different microphone. When Lango is not sure, it leaves nothing out and coaches the whole recording.')}
            </T>
            <Button label={t('Check again')} icon="mic" onPress={() => setCheck('idle')} style={{ marginTop: 24 }} />
            <Button label={t('Record my voice again')} variant="secondary" onPress={() => { setCheck('idle'); setNote(''); setView('ready'); }} style={{ marginTop: 10 }} />
            <Button label={t('Done')} variant="ghost" onPress={done} style={{ marginTop: 4 }} />
          </>
        ) : check === 'checking' ? (
          <View style={{ alignItems: 'center', paddingTop: 60 }} accessibilityLiveRegion="polite">
            <ActivityIndicator size="large" color={colors.brand} />
            <T w="bold" size={20} style={{ marginTop: 20, textAlign: 'center' }}>{t('Comparing with your voiceprint...')}</T>
          </View>
        ) : (
          <>
            <T w="bold" size={24} style={[styles.title, { marginTop: 4 }]} accessibilityRole="header">{t('Now let us check it')}</T>
            <T size={15} color={colors.inkSoft} style={styles.lead}>{t('Tap the mic and talk for 15 seconds about anything, in your own words. Lango will tell you if it recognises you.')}</T>
            <View style={[styles.ringBox, { marginTop: 28 }]}>
              <Animated.View style={[styles.halo, { opacity: recording ? 1 : 0, transform: [{ scale: grow(mic.meter.level, 0.45) }] }]} />
              <Pressable
                onPress={() => { tap('medium'); if (recording) endCheck(); else if (!mic.starting && !mic.stopping) startCheck(); }}
                style={[styles.core, { width: 112, height: 112, borderRadius: 56 }]}
                accessibilityRole="button"
                accessibilityLabel={t(recording ? 'Stop' : 'Start')}
              >
                {mic.starting || mic.stopping ? <ActivityIndicator color={colors.white} /> : <Ionicons name={recording ? 'stop' : 'mic'} size={44} color={colors.white} />}
              </Pressable>
            </View>
            <T w="semibold" size={16} style={{ textAlign: 'center', marginTop: 8, minHeight: 24 }} accessibilityLiveRegion="polite">
              {recording ? t('Listening... {n}s', { n: Math.max(0, CHECK_MAX_SEC - checkSec) }) : t('Tap to start')}
            </T>
            {noteLine}
            <Button label={t('Skip the check')} variant="ghost" onPress={done} disabled={recording} style={{ marginTop: 12 }} />
          </>
        )}
      </>
    );
  } else {
    // The voiceprint exists: its state, and everything the learner can do with it.
    const v = voice!;
    body = (
      <>
        <Badge icon="finger-print" color={v.on ? colors.brand : colors.inkFaint} />
        <T w="bold" size={24} style={styles.title} accessibilityRole="header">{t(v.on ? 'Voice recognition is on' : 'Voice recognition is off')}</T>
        <T size={15} color={colors.inkSoft} style={styles.lead}>
          {t(v.on ? 'In a recording with other people, Lango coaches only what you said. When it is not sure which voice is yours, it coaches everything.' : 'Lango coaches everything it hears in a recording. Your voiceprint is kept on this device until you delete it.')}
        </T>
        <Card style={{ marginTop: 18 }}>
          <Fact icon="calendar-outline" text={t('Voiceprint made on {date}.', { date: fmtDate(v.at) })} />
          <Fact icon={v.checkedAt ? 'checkmark-circle-outline' : 'help-circle-outline'} text={v.checkedAt ? (v.confidence != null ? t('Last check passed: {n} out of 100.', { n: v.confidence }) : t('Last check passed.')) : t('Not checked yet.')} />
          <Fact icon="phone-portrait-outline" text={t('Kept on this device only. It does not travel with your account.')} last />
        </Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          <Chip label={t('On')} icon="checkmark" active={v.on} onPress={() => patchProfile({ voiceId: { ...v, on: true } })} />
          <Chip label={t('Off')} icon="close" active={!v.on} color={colors.inkSoft} onPress={() => patchProfile({ voiceId: { ...v, on: false } })} />
        </View>
        {noteLine}
        <Button label={t('Check my voice')} icon="mic" onPress={() => { setNote(''); setCheck('idle'); setScore(null); setView('check'); }} style={{ marginTop: 18 }} />
        <Button label={t('Record my voice again')} variant="secondary" onPress={() => { setNote(''); setView('intro'); }} style={{ marginTop: 10 }} />
        {asking ? (
          <Card style={{ marginTop: 14 }}>
            <T w="semibold" size={15}>{t('Delete your voiceprint?')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{t('Voice recognition turns off and the voiceprint is removed from this device. Your sessions and recordings stay.')}</T>
            <Button label={t('Delete my voiceprint')} icon="trash" variant="dark" onPress={() => { patchProfile({ voiceId: null }); agreedAt.current = 0; setAsking(false); setNote(t('Your voiceprint was deleted.')); setView('intro'); }} style={{ marginTop: 12 }} />
            <Button label={t('Cancel')} variant="ghost" onPress={() => setAsking(false)} style={{ marginTop: 4 }} />
          </Card>
        ) : (
          <Button label={t('Delete my voiceprint')} icon="trash" variant="ghost" onPress={() => setAsking(true)} style={{ marginTop: 4 }} />
        )}
      </>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('My voice')} onBack={back} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">{body}</ScrollView>
    </Screen>
  );
}

function Badge({ icon, color = colors.brand }: { icon: keyof typeof Ionicons.glyphMap; color?: string }) {
  return <View style={[styles.badge, { backgroundColor: color }]}><Ionicons name={icon} size={34} color={colors.white} /></View>;
}

function Fact({ icon, text, last }: { icon: keyof typeof Ionicons.glyphMap; text: string; last?: boolean }) {
  return (
    <View style={[{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }, !last && { marginBottom: 14 }]}>
      <Ionicons name={icon} size={20} color={colors.brand} style={{ marginTop: 1 }} />
      <T size={14} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 40, width: '100%', maxWidth: 520, alignSelf: 'center' },
  badge: { alignSelf: 'center', width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  title: { textAlign: 'center', marginTop: 16, lineHeight: 32 },
  lead: { textAlign: 'center', marginTop: 8, lineHeight: 22 },
  link: { alignSelf: 'center', padding: 10, marginTop: 4 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.grammarSoft, borderRadius: radius.sm, padding: 12, marginTop: 12 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 10 },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dotNow: { backgroundColor: colors.brandSoft, borderWidth: 2, borderColor: colors.brand },
  dotDone: { backgroundColor: colors.good },
  phraseBox: { minHeight: 104, justifyContent: 'center', marginTop: 14, paddingHorizontal: 4 },
  ringBox: { alignSelf: 'center', width: RING, height: RING, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  halo: { position: 'absolute', width: 112, height: 112, borderRadius: 56, backgroundColor: colors.brandSoft },
  core: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
