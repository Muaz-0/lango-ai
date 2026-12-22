import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { grow, useRecorderMeter } from '@/lib/recorderMeter';
import { Card, Chip, Screen, T, fmtDate, fmtTime, tap } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { Waveform } from '@/components/Waveform';
import { Analyzing } from '@/components/Analyzing';
import { FriendlyError, getHealth, hasApi, transcribe, type Transcript } from '@/lib/api';
import { newRequestId } from '@/lib/netError';
import { countWords } from '@/lib/analysis';
import { ideasFor, samplesFor } from '@/lib/samples';
import { TargetPicker } from '@/components/TargetPicker';
import { usePracticeLanguage } from '@/lib/usePractice';
import { isTarget, targetName, varietyLabel, type Target } from '@/lib/target';
import { ownSessions, useStore } from '@/lib/store';
import { skillWords } from '@/lib/skillText';
import { useRunSession } from '@/lib/useRunSession';
import { setRecordingNow } from '@/lib/recordingSignal';
import { colors, CONTEXTS, ContextKey, radius, shadow, shadowLg } from '@/lib/theme';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';
import { ensureAiConsent } from '@/lib/consent';
import { stopSpeaking } from '@/lib/voice';
import { hasNewNative } from '@/lib/liveSpeech';
import { useT } from '@/lib/useT';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { LONG_BPS, LONG_MAX_SEC, LONG_WARN_SEC } from '@/lib/recordingLimit';
import { dirIcon, langInText, ltr, startSpace, tr } from '@/lib/i18n';

// Browsers keep the mic in the background; phones need an app build with the recording service.
const BACKGROUND_OK = Platform.OS === 'web' || hasNewNative();
const MIN_SEC = 3;

const PRESET = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  web: { mimeType: 'audio/webm', bitsPerSecond: LONG_BPS },
};

type Problem = { message: string; uri?: string; duration?: number; permission?: boolean; ref?: string };
// Whisper heard a different language from the one being practiced.
type Mismatch = { heard: Target | 'other'; as: Target; res: Transcript; uri: string; duration: number };

export default function Practice() {
  const router = useRouter();
  const { profile, sessions, patchProfile, learning } = useStore();
  const params = useLocalSearchParams<{ context?: string; idea?: string; ideaMeaning?: string; ideaTarget?: string; focus?: string }>();
  // On phone-sized screens the mic has to fit above the tab bar without scrolling.
  const short = useWindowDimensions().height < 900;
  const [context, setContext] = useState<ContextKey>(profile?.goal || 'casual');
  // A "next practice" tip can pick the setting (for example a professional answer once scores rise).
  const [seenParam, setSeenParam] = useState<string | undefined>(undefined);
  if (params.context !== seenParam) {
    setSeenParam(params.context);
    if (params.context && CONTEXTS.some((c) => c.key === params.context)) setContext(params.context as ContextKey);
  }
  const [promptIdx, setPromptIdx] = useState(0);
  // A new task from today's plan shows first again.
  const [seenIdea, setSeenIdea] = useState<string | undefined>(undefined);
  if (params.idea !== seenIdea) {
    setSeenIdea(params.idea);
    setPromptIdx(0);
  }
  // Arriving from Practice after "I'm confident": a reminder of the target, until it is dismissed or used.
  const [focusOff, setFocusOff] = useState<string | undefined>(undefined);
  const focus = params.focus && params.focus !== focusOff ? learning.skills.find((k) => k.id === params.focus) : undefined;
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [mismatch, setMismatch] = useState<Mismatch | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [showSamples, setShowSamples] = useState(() => !sessions.some((s) => s.source !== 'sample'));
  const [voiceReady, setVoiceReady] = useState<boolean | null>(hasApi ? null : false);
  const { step, setStep, run } = useRunSession();
  const { t, lang } = useT();
  const { target, variety, setPractice } = usePracticeLanguage();
  const busy = useRef(false);
  const recordingRef = useRef(false);
  useEffect(() => { recordingRef.current = recording; }, [recording]);
  // Tells the Record button in the bottom bar. Leaving the screen always clears it.
  useEffect(() => { setRecordingNow(recording); return () => setRecordingNow(false); }, [recording]);

  const recorder = useAudioRecorder(PRESET as any);
  // The recorder is read a few times a second, but only the halo follows the loudness: the screen itself
  // redraws once a second, so the page stays smooth on slower phones while the mic is on.
  const meter = useRecorderMeter(recorder, recording);
  const rs = meter.status;
  // A slow breathing glow around the idle mic says "tap me" (the button itself stays still, so it is easy to tap). Off while recording and with reduced motion.
  const reduced = useReducedMotion();
  const [breath] = useState(() => new Animated.Value(0));
  // Record stays mounted as a tab, so the pulse runs only while the screen is on view.
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const breathing = focused && !recording && !step && !reduced;
  useEffect(() => {
    if (!breathing) { breath.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(breath, { toValue: 1, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [breathing, breath]);
  const seconds = rs.seconds;
  // A mic that hears nothing (wrong input, muted laptop mic) after a few seconds.
  const cannotHear = recording && rs.metering && seconds >= 4 && !rs.heard;

  // Record is the landing screen, so nothing is fetched when it opens. The first tap on the mic asks the
  // server whether voice coaching is up (in the background, so recording starts at once). Only a server that
  // says voice is down switches the mic off, not a check that itself fails.
  const checked = useRef(false);
  const checkVoice = () => {
    if (!hasApi || checked.current) return;
    checked.current = true;
    getHealth().then((h) => setVoiceReady(h ? Boolean(h.transcription) : true));
  };

  // Leaving the app while recording. App builds with background recording (and browsers) keep
  // listening; older app builds lose the mic, so the take ends there and what was said is kept.
  const [awayNote, setAwayNote] = useState('');
  const away = useRef(false);
  // A take that ended while Lango was in the background is coached once the learner is back.
  const pending = useRef<{ uri: string; duration: number } | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && pending.current) {
        const p = pending.current;
        pending.current = null;
        process(p.uri, p.duration);
        return;
      }
      if (!recordingRef.current) return;
      if (st !== 'active') {
        if (BACKGROUND_OK) away.current = true;
        else {
          setAwayNote(tr('Recording stopped when you left the app. We kept what you said up to then.'));
          stop();
        }
        return;
      }
      if (!away.current) return;
      away.current = false;
      // Back in the app: still recording, or did a call or the system stop the mic?
      if (recorder.isRecording) setAwayNote(tr('Lango kept recording while you were away.'));
      else {
        setAwayNote(tr('Recording was interrupted while you were away. We kept what you said up to then.'));
        stop();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switching to another tab cancels the take, so the mic never keeps listening out of sight.
  useFocusEffect(useCallback(() => () => {
    if (recordingRef.current) stop(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  // No time limit. A recording only ends by itself when it is about as large as one upload can carry.
  useEffect(() => {
    if (recording && seconds >= LONG_MAX_SEC) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  // Arabic ideas come with their meaning for people who read the app in English.
  const prompts = ideasFor(target, context).map((p) => ({ text: p.text, meaning: lang === 'en' ? p.en : '' }));
  // A task from today's plan (CoachPlan) comes first, until the learner asks for another idea.
  const planned = typeof params.idea === 'string' && params.idea && params.ideaTarget === target ? { text: params.idea, meaning: typeof params.ideaMeaning === 'string' ? params.ideaMeaning : '' } : null;
  const usePlanned = planned && promptIdx === 0;
  const idea = usePlanned ? planned : prompts[(planned ? promptIdx - 1 : promptIdx) % prompts.length];
  const sampleList = samplesFor(target);

  async function start() {
    if (busy.current) return;
    busy.current = true;
    checkVoice();
    setProblem(null);
    setMismatch(null);
    meter.reset();
    try {
      if (!(await ensureAiConsent(profile, patchProfile))) return;
      stopSpeaking();
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setProblem({ message: 'Lango needs microphone access to hear you practice.', permission: true });
        return;
      }
      // Builds with the background recording service keep the mic on when the screen locks.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, ...(BACKGROUND_OK && Platform.OS !== 'web' ? { allowsBackgroundRecording: true } : null) });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setAwayNote('');
      away.current = false;
      setRecording(true);
      tap('medium');
    } catch {
      setProblem({ message: Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.' });
    } finally {
      busy.current = false;
    }
  }

  async function stop(cancel = false) {
    if (busy.current) return;
    busy.current = true;
    const duration = Math.max(meter.durationMs(), meter.longestMs()) / 1000;
    try {
      await recorder.stop();
    } catch {}
    setRecording(false);
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    busy.current = false;
    if (cancel) return;
    tap('medium');
    const uri = recorder.uri;
    if (!uri) return setProblem({ message: 'The recording did not save. Please try again.' });
    if (duration < MIN_SEC) return setProblem({ message: tr('Talk for at least {n} seconds so there is something to coach.', { n: MIN_SEC }) });
    // Phones pause network access in the background, so wait until Lango is open again.
    if (Platform.OS !== 'web' && AppState.currentState !== 'active') {
      pending.current = { uri, duration };
      return;
    }
    process(uri, duration);
  }

  async function process(uri: string, duration: number, as: Target = target, force = false) {
    setProblem(null);
    setMismatch(null);
    setStep('upload');
    const timer = setTimeout(() => setStep('transcribe'), 900);
    // One id for this take's transcription and analysis, so the server logs line up with an error.
    const rid = newRequestId();
    try {
      const res = await transcribe(uri, as, force, rid);
      clearTimeout(timer);
      if (countWords(res.text) < 3) {
        setStep(null);
        return setProblem({ message: 'We could not hear enough speech. Try again a little closer to the mic.' });
      }
      // Whisper told to expect one language quietly translates another, so ask before coaching.
      if (!force && res.detected && res.detected !== as) {
        setStep(null);
        return setMismatch({ heard: res.detected, as, res, uri, duration });
      }
      await coach(res, duration, as, uri, rid);
    } catch (e) {
      clearTimeout(timer);
      setStep(null);
      setProblem({ message: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', uri, duration, ref: e instanceof FriendlyError ? e.ref : undefined });
    }
  }

  async function coach(res: Transcript, duration: number, as: Target, uri?: string, rid?: string) {
    setMismatch(null);
    try {
      await run({ transcript: res.text, segments: res.segments, words: res.words, audioUri: uri, context, source: 'voice', durationSec: res.duration ?? duration, target: as, variety, rid, skillId: focus && focus.target === as ? focus.id : undefined });
    } catch (e) {
      setStep(null);
      setProblem({ message: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', uri, duration, ref: e instanceof FriendlyError ? e.ref : undefined });
    }
  }

  /** Practice the language that was actually spoken. Whisper already wrote it down in that language. */
  function switchTo(heard: Target, m: Mismatch) {
    setPractice(heard, variety);
    coach(m.res, m.duration, heard, m.uri);
  }

  const recent = useMemo(() => ownSessions(sessions).slice(0, 3), [sessions]);
  const ctxLabel = t(CONTEXTS.find((c) => c.key === context)?.label || 'Casual');
  const state = step ? 'processing' : recording ? 'recording' : 'ready';

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} scrollEnabled={!recording}>
        <View style={styles.top}>
          <Pressable onPress={() => { tap(); router.push('/profile'); }} disabled={recording} accessibilityRole="button" accessibilityLabel={t('Profile')} hitSlop={6}>
            <Avatar name={profile?.name} photo={profile?.photo} size={40} ring={false} />
          </Pressable>
          <View style={[{ flex: 1, minWidth: 0 }, startSpace(12)]}>
            <T w="extrabold" size={26} style={{ lineHeight: 32 }} accessibilityRole="header">{t("Let's hear you.")}</T>
            <T size={13} color={colors.inkSoft} numberOfLines={2}>{t("Speak naturally. I'll help you understand how you communicate.")}</T>
          </View>
        </View>

        {/* What will be practiced: one line, opened only to change it. */}
        <Pressable
          onPress={() => { if (!recording) { tap(); setShowSetup((v) => !v); } }}
          style={({ pressed }) => [styles.setup, { opacity: pressed || recording ? 0.75 : 1 }]}
          accessibilityRole="button"
          accessibilityState={{ expanded: showSetup }}
          accessibilityLabel={`${t('Language to practice')}: ${t(targetName(target))}. ${t('Conversation type')}: ${ctxLabel}`}
        >
          <Ionicons name="language" size={18} color={colors.brand} />
          <T w="semibold" size={14} style={{ flexShrink: 1 }} numberOfLines={1}>{target === 'ar' ? t(varietyLabel(variety)) : t(targetName(target))}</T>
          <View style={styles.dot} />
          <Ionicons name={(CONTEXTS.find((c) => c.key === context)?.icon || 'people') as any} size={16} color={colors.inkSoft} />
          <T size={14} color={colors.inkSoft} style={{ flex: 1 }} numberOfLines={1}>{ctxLabel}</T>
          <T w="semibold" size={13} color={colors.brand}>{t(showSetup ? 'Done' : 'Change')}</T>
        </Pressable>
        {showSetup && !recording ? (
          <View style={styles.setupBox}>
            <T w="semibold" size={13} color={colors.inkSoft} style={{ marginBottom: 8 }}>{t('Language to practice')}</T>
            <TargetPicker compact target={target} variety={variety} onChange={(tg, v) => { if (!recording) { setPractice(tg, v); setPromptIdx(0); setProblem(null); } }} />
            <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 14, marginBottom: 8 }}>{t('Conversation type')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CONTEXTS.map((c) => (
                <Chip key={c.key} label={t(c.label)} icon={c.icon as any} active={context === c.key} onPress={() => { setContext(c.key); setPromptIdx(0); }} />
              ))}
            </View>
          </View>
        ) : null}

        {/* The stage: status, the mic, the time and the live waveform. */}
        <View style={[styles.stage, recording && styles.stageOn]}>
          <View style={[styles.status, state === 'recording' ? styles.statusRec : state === 'processing' ? styles.statusBusy : null]} accessibilityLiveRegion="polite">
            {state === 'recording' ? <View style={styles.recDot} /> : <Ionicons name={state === 'processing' ? 'sparkles' : voiceReady === false ? 'cloud-offline-outline' : 'radio-button-on'} size={12} color={state === 'processing' ? colors.violet1 : voiceReady === false ? colors.inkFaint : colors.good} />}
            <T w="semibold" size={12} color={state === 'recording' ? colors.grammar : state === 'processing' ? colors.violet1 : colors.inkSoft}>
              {t(state === 'recording' ? 'Recording' : state === 'processing' ? 'Analyzing' : voiceReady === false ? 'Voice coaching is offline right now' : 'Ready')}
            </T>
          </View>
          <View style={[styles.micArea, short && { paddingVertical: 10 }]}>
            <Animated.View style={[styles.halo, short && styles.haloShort, { transform: [{ scale: recording ? grow(meter.level, 0.32) : breath.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.92, 1.06, 0.92] }) }], opacity: recording ? 1 : breath.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.6, 0] }) }]} />
            <Pressable
              onPress={() => (recording ? stop() : start())}
              accessibilityRole="button"
              accessibilityLabel={t(recording ? 'Stop recording' : 'Start recording')}
              // A take that is already running can always be stopped.
              disabled={voiceReady === false && !recording}
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }], opacity: voiceReady === false && !recording ? 0.4 : 1 })}
            >
              <LinearGradient colors={recording ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={[styles.mic, short && styles.micShort]}>
                <Ionicons name={recording ? 'stop' : 'mic'} size={recording ? 46 : 58} color={colors.white} />
              </LinearGradient>
            </Pressable>
          </View>
          {recording ? (
            <T w="bold" size={32} style={{ fontVariant: ['tabular-nums'], lineHeight: 40 }} accessibilityLabel={t('Recording time {time}', { time: fmtTime(seconds) })}>
              {fmtTime(seconds)}
            </T>
          ) : (
            <T w="bold" size={22} style={{ lineHeight: 30 }} color={voiceReady === false ? colors.inkFaint : colors.ink}>{t('Start Recording')}</T>
          )}
          <Waveform level={meter.level} active={recording} color={recording ? colors.brand : colors.inkFaint} height={short ? 40 : 48} />
          <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 8 }}>
            {t(cannotHear ? 'We cannot hear you yet. Check your microphone, or move a little closer.' : recording ? 'Lango is listening to how you speak. Stop when you are done.' : voiceReady === false ? 'Voice coaching is offline right now' : 'When you stop, Lango writes down what you said and analyzes it. Your results open right after.')}
          </T>
          {recording ? (
            <>
              <Pressable onPress={() => stop()} style={({ pressed }) => [styles.stopBtn, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Stop and analyze')}>
                <View style={styles.stopIcon} />
                <T w="semibold" size={15} color={colors.white}>{t('Stop and analyze')}</T>
              </Pressable>
              <View style={styles.recStatus}>
                <Ionicons name="information-circle-outline" size={14} color={colors.inkSoft} />
                <T size={12} color={colors.inkSoft} style={{ flexShrink: 1 }}>
                  {seconds >= LONG_WARN_SEC ? t('Less than a minute left. This recording will finish by itself.') : BACKGROUND_OK ? t('Recording. It keeps going if you lock your screen or switch apps.') : t('Recording. Keep Lango open until you finish.')}
                </T>
              </View>
              <Pressable onPress={() => stop(true)} style={{ marginTop: 6, padding: 8 }} accessibilityRole="button">
                <T w="semibold" size={14} color={colors.inkFaint}>{t('Cancel')}</T>
              </Pressable>
            </>
          ) : null}
          {awayNote ? <T size={13} color={colors.inkSoft} style={{ marginTop: 10, textAlign: 'center' }}>{awayNote}</T> : null}
        </View>

        {mismatch ? (
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft, marginTop: 14 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="language" size={22} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>
                {isTarget(mismatch.heard)
                  ? t('That sounded like {heard}, but you are practicing {language}.', { heard: langInText(targetName(mismatch.heard)), language: langInText(targetName(mismatch.as)) })
                  : t('That did not sound like {language}. Check the language to practice above, then try again.', { language: langInText(targetName(mismatch.as)) })}
              </T>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              {isTarget(mismatch.heard) ? (
                <Chip label={t('Practice {language}', { language: langInText(targetName(mismatch.heard)) })} icon="swap-horizontal" active onPress={() => switchTo(mismatch.heard as Target, mismatch)} />
              ) : null}
              <Chip label={t('Keep {language}', { language: langInText(targetName(mismatch.as)) })} icon="checkmark" onPress={() => process(mismatch.uri, mismatch.duration, mismatch.as, true)} />
            </View>
          </Card>
        ) : null}

        {problem ? (
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft, marginTop: 14 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="information-circle" size={22} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>{t(problem.message)}</T>
            </View>
            {problem.ref ? <T size={10} color={colors.inkSoft} style={{ marginTop: 6, opacity: 0.8 }}>{t('Ref')} {problem.ref}</T> : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              {problem.uri ? <Chip label={t('Try again')} icon="refresh" onPress={() => process(problem.uri!, problem.duration || 0)} /> : null}
              {problem.permission && Platform.OS !== 'web' ? <Chip label={t('Open settings')} icon="settings" onPress={() => Linking.openSettings()} /> : null}
              <Chip label={t('Type instead')} icon="create" onPress={() => router.push({ pathname: '/write', params: { context } })} />
            </View>
          </Card>
        ) : null}

        {!recording ? (
          <>
            {focus ? (
              <Card style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderColor: colors.brandSoft }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={12} color={colors.brand}>{t('YOUR LEARNING TARGET')}</T>
                  <T w="medium" size={15} style={{ marginTop: 2 }}>
                    {focus.category === 'filler'
                      ? t('Try to pause silently instead of saying "{target}" in this recording.', { target: skillWords(focus) })
                      : t('Try using "{target}" naturally in your next recording.', { target: skillWords(focus) })}
                  </T>
                </View>
                <Pressable onPress={() => { tap(); setFocusOff(focus.id); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Close')} style={styles.shuffle}>
                  <Ionicons name="close" size={20} color={colors.brand} />
                </Pressable>
              </Card>
            ) : (
              <Card style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={12} color={colors.brand}>{t(usePlanned ? "TODAY'S PLAN" : 'NEED AN IDEA?')}</T>
                  <T w="medium" size={15} style={{ marginTop: 2 }} content>{idea.text}</T>
                  {idea.meaning ? <T size={12} color={colors.inkSoft} content>{idea.meaning}</T> : null}
                </View>
                <Pressable onPress={() => { tap(); setPromptIdx((i) => i + 1); }} hitSlop={10} accessibilityLabel={t('Another idea')} style={styles.shuffle}>
                  <Ionicons name="shuffle" size={20} color={colors.brand} />
                </Pressable>
              </Card>
            )}

            {/* Free speaking is the main way in. Everything else is secondary and says what it is for. */}
            <T w="bold" size={15} style={{ marginTop: 20, marginBottom: 8 }}>{t('Other ways to practice')}</T>
            <Option
              icon="briefcase-outline"
              title={t('Professional practice')}
              body={t('Practice work-related communication.')}
              active={context === 'professional'}
              onPress={() => { setContext(context === 'professional' ? (profile?.goal && profile.goal !== 'professional' ? profile.goal : 'casual') : 'professional'); setPromptIdx(0); }}
            />
            <Option icon="create-outline" title={t('Type or paste')} body={t('Check a message or email')} onPress={() => router.push({ pathname: '/write', params: { context } })} />
            <Option icon="play-circle-outline" title={t('Try a sample')} body={t('See how coaching works')} active={showSamples} onPress={() => setShowSamples((v) => !v)} />
            {TEXT_NUMBER && target === 'en' ? (
              <Pressable onPress={() => { tap(); openTextCoach(); }} style={({ pressed }) => [styles.imessage, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="link" accessibilityLabel={t('Coach me over iMessage')}>
                <View style={styles.imessageIcon}><Ionicons name="chatbubble-ellipses" size={20} color={colors.white} /></View>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={15}>{t('Coach me over iMessage')}</T>
                  <T size={12} color={colors.inkSoft}>{t('Voice note (iPhone) or text to {number}', { number: ltr(prettyNumber()) })}</T>
                </View>
                <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
              </Pressable>
            ) : null}
            {showSamples ? (
              <View style={{ marginTop: 12, gap: 10 }}>
                {sampleList.map((s) => (
                  <Pressable key={s.title} onPress={() => { tap(); run({ transcript: s.text, context: s.context, source: 'sample', target, variety: s.variety }); }} style={styles.sample}>
                    <View style={{ flex: 1 }}>
                      <T w="semibold" size={15}>{t(s.title)}{s.variety ? ` · ${t(varietyLabel(s.variety))}` : ''}</T>
                      <T size={13} color={colors.inkSoft} numberOfLines={2} content>{s.text}</T>
                    </View>
                    <Ionicons name={dirIcon('arrow-forward-circle')} size={28} color={colors.brand} />
                  </Pressable>
                ))}
              </View>
            ) : null}

            {recent.length ? (
              <>
                <View style={styles.recentHead}>
                  <T w="bold" size={16}>{t('Recent speaking')}</T>
                  <Pressable onPress={() => router.push('/sessions')} hitSlop={8}><T w="semibold" size={13} color={colors.brand}>{t('See all')}</T></Pressable>
                </View>
                {recent.map((r) => (
                  <Pressable key={r.id} onPress={() => { tap(); router.push(`/session/${r.id}`); }} style={({ pressed }) => [styles.recent, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
                    <Ionicons name={r.source === 'voice' ? 'mic' : r.source === 'talk' ? 'chatbubbles' : 'create'} size={16} color={colors.brand} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={13} numberOfLines={1} content>{r.transcript}</T>
                      <T size={11} color={colors.inkFaint}>{fmtDate(r.createdAt)} · {t('{n} words', { n: r.wordCount })}</T>
                    </View>
                    <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} />
                  </Pressable>
                ))}
              </>
            ) : null}

            <View style={styles.privacy}>
              <Ionicons name="lock-closed" size={14} color={colors.inkFaint} />
              <T size={12} color={colors.inkFaint} style={{ flex: 1 }}>{t('The mic is on only while the button shows stop. Recordings are used only to create your feedback and are not kept on our servers.')}</T>
            </View>
          </>
        ) : null}
      </ScrollView>
      {step ? <Analyzing step={step} target={target} /> : null}
    </Screen>
  );
}

function Option({ icon, title, body, onPress, active }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.option, active && styles.optionOn, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityState={{ selected: !!active }} accessibilityLabel={title}>
      <View style={styles.optionIcon}><Ionicons name={icon} size={20} color={colors.brand} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={14}>{title}</T>
        <T size={12} color={colors.inkSoft}>{body}</T>
      </View>
      <Ionicons name={active ? 'checkmark-circle' : dirIcon('chevron-forward')} size={18} color={active ? colors.brand : colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center' },
  setup: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: colors.line },
  setupBox: { marginTop: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: colors.line },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.inkFaint },
  stage: { marginTop: 14, backgroundColor: colors.card, borderRadius: radius.xl, paddingTop: 14, paddingBottom: 18, paddingHorizontal: 16, alignItems: 'center', ...shadow },
  stageOn: { borderWidth: 1.5, borderColor: colors.brandSoft },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.cardMuted, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  statusRec: { backgroundColor: colors.grammarSoft },
  statusBusy: { backgroundColor: colors.vocabSoft },
  recStatus: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, backgroundColor: colors.cardMuted, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.grammar },
  shuffle: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  micArea: { alignItems: 'center', justifyContent: 'center', paddingVertical: 22 },
  haloShort: { width: 168, height: 168, borderRadius: 84 },
  halo: { position: 'absolute', width: 196, height: 196, borderRadius: 98, backgroundColor: 'rgba(236,45,94,0.14)' },
  micShort: { width: 128, height: 128, borderRadius: 64 },
  mic: { width: 150, height: 150, borderRadius: 75, alignItems: 'center', justifyContent: 'center', ...shadowLg },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8, borderWidth: 1.5, borderColor: 'transparent', ...shadow },
  optionOn: { borderColor: colors.brand },
  optionIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  stopBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 22, paddingVertical: 12, minHeight: 48 },
  stopIcon: { width: 12, height: 12, borderRadius: 2, backgroundColor: colors.white },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: colors.line },
  imessage: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 1.5, borderColor: colors.brandSoft },
  imessageIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#34C759', alignItems: 'center', justifyContent: 'center' },
  recentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 8 },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8, borderWidth: 1, borderColor: colors.line },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 22, paddingHorizontal: 4 },
});
