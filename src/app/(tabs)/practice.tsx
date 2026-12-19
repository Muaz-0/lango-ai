import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { Card, Chip, Screen, T, fmtTime, tap } from '@/components/ui';
import { Analyzing } from '@/components/Analyzing';
import { FriendlyError, getHealth, hasApi, transcribe, type Transcript } from '@/lib/api';
import { countWords } from '@/lib/analysis';
import { ideasFor, samplesFor } from '@/lib/samples';
import { TargetPicker } from '@/components/TargetPicker';
import { usePracticeLanguage } from '@/lib/usePractice';
import { asTarget, isTarget, targetName, varietyLabel, type Target } from '@/lib/target';
import { planNext, tagOf } from '@/lib/coachPlan';
import { ChallengeBanner } from '@/components/NextChallenge';
import { useStore } from '@/lib/store';
import { useRunSession } from '@/lib/useRunSession';
import { colors, CONTEXTS, ContextKey, radius, shadow } from '@/lib/theme';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';
import { ensureAiConsent } from '@/lib/consent';
import { stopSpeaking } from '@/lib/voice';
import { useT } from '@/lib/useT';
import { dirIcon, langInText, ltr, tr } from '@/lib/i18n';

const MAX_SEC = 180;
const MIN_SEC = 3;

const PRESET = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

type Problem = { message: string; uri?: string; duration?: number; permission?: boolean };
// Whisper heard a different language from the one being practiced.
type Mismatch = { heard: Target | 'other'; as: Target; res: Transcript; uri: string; duration: number };

export default function Practice() {
  const router = useRouter();
  const { profile, sessions, patchProfile } = useStore();
  const [chosen, setChosen] = useState<ContextKey>(profile?.goal || 'casual');
  // The plan picked for this challenge, until the conversation type is changed by hand.
  const [chosenFor, setChosenFor] = useState<string | null>(null);
  const [promptIdx, setPromptIdx] = useState(0);
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [mismatch, setMismatch] = useState<Mismatch | null>(null);
  const [showSamples, setShowSamples] = useState(() => !sessions.some((s) => s.source !== 'sample'));
  const [voiceReady, setVoiceReady] = useState<boolean | null>(hasApi ? null : false);
  const { step, setStep, run } = useRunSession();
  const { t, lang } = useT();
  const { target, variety, setPractice } = usePracticeLanguage();
  const busy = useRef(false);

  // Next Challenge: opened with ?challenge=<session id> (or "next" for the newest), it practices that plan.
  const { challenge } = useLocalSearchParams<{ challenge?: string }>();
  const [doneFrom, setDoneFrom] = useState<string | null>(null);
  const fromSession = challenge && challenge !== 'next' ? sessions.find((x) => x.id === challenge) : undefined;
  useEffect(() => {
    // The challenge belongs to the language of the session it came from.
    if (fromSession && asTarget(fromSession.target) !== target) setPractice(asTarget(fromSession.target), fromSession.variety || variety);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge]);
  const planned = useMemo(() => (challenge ? planNext(sessions, target, fromSession?.id) : null), [challenge, sessions, target, fromSession?.id]);
  const plan = planned && planned.from !== doneFrom ? planned : null;
  const context: ContextKey = plan && chosenFor !== plan.from ? plan.context : chosen;

  const recordingRef = useRef(false);
  useEffect(() => { recordingRef.current = recording; }, [recording]);

  const recorder = useAudioRecorder(PRESET as any);
  const rs = useAudioRecorderState(recorder, 120);
  const seconds = Math.floor((rs.durationMillis || 0) / 1000);
  const level = rs.metering != null ? Math.max(0, Math.min(1, (rs.metering + 55) / 55)) : 0;
  // Loudest moment of this take, to notice a mic that hears nothing (wrong input, muted laptop mic).
  const peak = useRef(0);
  if (recording && level > peak.current) peak.current = level;
  const cannotHear = recording && rs.metering != null && seconds >= 4 && peak.current < 0.15;

  useEffect(() => {
    if (!hasApi) return;
    // Only switch the mic off when the server says voice is down, not when the check itself fails.
    getHealth().then((h) => setVoiceReady(h ? Boolean(h.transcription) : true));
  }, []);

  // Phones stop the mic when the app leaves the screen, so end the take cleanly instead of hanging.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && recordingRef.current) {
        stop(true);
        setProblem({ message: 'Recording stopped because you left the app. Tap the mic to try again.' });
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

  useEffect(() => {
    if (recording && seconds >= MAX_SEC) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  // Arabic ideas come with their meaning for people who read the app in English.
  const prompts = ideasFor(target, context).map((p) => ({ text: p.text, meaning: lang === 'en' ? p.en : '' }));
  const idea = prompts[promptIdx % prompts.length];
  const sampleList = samplesFor(target);

  async function start() {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    setMismatch(null);
    peak.current = 0;
    try {
      if (!(await ensureAiConsent(profile, patchProfile))) return;
      stopSpeaking();
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setProblem({ message: 'Lango needs microphone access to hear you practice.', permission: true });
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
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
    const duration = (rs.durationMillis || 0) / 1000;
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
    process(uri, duration);
  }

  async function process(uri: string, duration: number, as: Target = target, force = false) {
    setProblem(null);
    setMismatch(null);
    setStep('upload');
    const timer = setTimeout(() => setStep('transcribe'), 900);
    try {
      const res = await transcribe(uri, as, force);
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
      await coach(res, duration, as);
    } catch (e) {
      clearTimeout(timer);
      setStep(null);
      setProblem({ message: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', uri, duration });
    }
  }

  async function coach(res: Transcript, duration: number, as: Target) {
    setMismatch(null);
    try {
      const tag = plan && plan.target === as ? tagOf(plan) : undefined;
      await run({ transcript: res.text, segments: res.segments, context, source: 'voice', durationSec: res.duration ?? duration, target: as, variety, challenge: tag });
      if (tag) setDoneFrom(tag.from);
    } catch {
      setStep(null);
      setProblem({ message: 'Something went wrong. Please try again.' });
    }
  }

  /** Practice the language that was actually spoken. Whisper already wrote it down in that language. */
  function switchTo(heard: Target, m: Mismatch) {
    setPractice(heard, variety);
    coach(m.res, m.duration, heard);
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false} scrollEnabled={!recording}>
        <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Practice')}</T>
        <T size={14} color={colors.inkSoft}>{t('Talk naturally for 30 seconds or more. We will coach you after.')}</T>

        <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 20, marginBottom: 10 }}>{t('Language to practice')}</T>
        <TargetPicker target={target} variety={variety} onChange={(tg, v) => { if (!recording) { setPractice(tg, v); setPromptIdx(0); setProblem(null); } }} />

        <T w="semibold" size={14} color={colors.inkSoft} style={{ marginTop: 20, marginBottom: 10 }}>{t('Conversation type')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CONTEXTS.map((c) => (
            <Chip key={c.key} label={t(c.label)} icon={c.icon as any} active={context === c.key} onPress={() => { setChosen(c.key); setChosenFor(plan?.from ?? null); setPromptIdx(0); }} />
          ))}
        </View>

        {plan ? <ChallengeBanner plan={plan} onClose={() => setDoneFrom(plan.from)} /> : (
        <Card style={{ marginTop: 18, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={12} color={colors.brand}>{t('NEED AN IDEA?')}</T>
            <T w="medium" size={15} style={{ marginTop: 2 }} content>{idea.text}</T>
            {idea.meaning ? <T size={12} color={colors.inkSoft} content>{idea.meaning}</T> : null}
          </View>
          <Pressable onPress={() => { tap(); setPromptIdx((i) => i + 1); }} hitSlop={10} accessibilityLabel={t('Another idea')} style={styles.shuffle}>
            <Ionicons name="shuffle" size={20} color={colors.brand} />
          </Pressable>
        </Card>
        )}

        <View style={styles.micArea}>
          <View style={[styles.halo, { transform: [{ scale: recording ? 1 + level * 0.32 : 1 }], opacity: recording ? 1 : 0 }]} />
          <Pressable
            onPress={() => (recording ? stop() : start())}
            accessibilityRole="button"
            accessibilityLabel={t(recording ? 'Stop recording' : 'Start recording')}
            disabled={voiceReady === false}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }], opacity: voiceReady === false ? 0.4 : 1 })}
          >
            <LinearGradient colors={recording ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
              <Ionicons name={recording ? 'stop' : 'mic'} size={recording ? 50 : 62} color={colors.white} />
            </LinearGradient>
          </Pressable>
          <T w="bold" size={30} style={{ marginTop: 22, fontVariant: ['tabular-nums'] }}>
            {recording ? fmtTime(seconds) : '0:00'}
          </T>
          <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>
            {t(cannotHear ? 'We cannot hear you yet. Check your microphone, or move a little closer.' : recording ? 'Listening... tap to finish' : voiceReady === false ? 'Voice coaching is offline right now' : 'Tap the mic and start talking')}
          </T>
          {recording ? (
            <Pressable onPress={() => stop(true)} style={{ marginTop: 14, padding: 8 }} accessibilityRole="button">
              <T w="semibold" size={14} color={colors.inkFaint}>{t('Cancel')}</T>
            </Pressable>
          ) : null}
        </View>

        {mismatch ? (
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft, marginBottom: 16 }}>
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
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft, marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="information-circle" size={22} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>{t(problem.message)}</T>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              {problem.uri ? <Chip label={t('Try again')} icon="refresh" onPress={() => process(problem.uri!, problem.duration || 0)} /> : null}
              {problem.permission && Platform.OS !== 'web' ? <Chip label={t('Open settings')} icon="settings" onPress={() => Linking.openSettings()} /> : null}
              <Chip label={t('Type instead')} icon="create" onPress={() => router.push({ pathname: '/write', params: { context } })} />
            </View>
          </Card>
        ) : null}

        {!recording ? (
          <>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Option icon="create-outline" title={t('Type or paste')} body={t('Check a message or email')} onPress={() => router.push({ pathname: '/write', params: { context } })} />
              <Option icon="play-circle-outline" title={t('Try a sample')} body={t('See how coaching works')} onPress={() => setShowSamples((v) => !v)} />
            </View>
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
            <View style={styles.privacy}>
              <Ionicons name="lock-closed" size={14} color={colors.inkFaint} />
              <T size={12} color={colors.inkFaint} style={{ flex: 1 }}>{t('Recordings are used only to create your feedback and are not kept on our servers.')}</T>
            </View>
          </>
        ) : null}
      </ScrollView>
      {step ? <Analyzing step={step} target={target} /> : null}
    </Screen>
  );
}

function Option({ icon, title, body, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.option, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={title}>
      <Ionicons name={icon} size={24} color={colors.brand} />
      <T w="semibold" size={15} style={{ marginTop: 8 }}>{title}</T>
      <T size={12} color={colors.inkSoft}>{body}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shuffle: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  micArea: { alignItems: 'center', paddingVertical: 34 },
  halo: { position: 'absolute', top: 14, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(236,45,94,0.14)' },
  mic: { width: 164, height: 164, borderRadius: 82, alignItems: 'center', justifyContent: 'center', ...shadow },
  option: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: colors.line },
  imessage: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 1.5, borderColor: colors.brandSoft },
  imessageIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#34C759', alignItems: 'center', justifyContent: 'center' },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 22, paddingHorizontal: 4 },
});
