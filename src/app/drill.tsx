import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { grow, useRecorderMeter } from '@/lib/recorderMeter';
import { Button, Card, Header, Screen, T, fmtTime, tap } from '@/components/ui';
import { ListenButton } from '@/components/Voice';
import { FriendlyError, transcribe } from '@/lib/api';
import { ensureAiConsent } from '@/lib/consent';
import { ownSessions, useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';
import { stopSpeaking, useVoiceReady } from '@/lib/voice';
import { asTarget, targetName, type Target } from '@/lib/target';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { langInText } from '@/lib/i18n';
import { useMicHold } from '@/lib/liveCoach';

const MAX_SEC = 30;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

type Item = { said: string; fix: string; why: string; target: Target };
type Result = { heard: string; score: number };

/** Words to compare, without punctuation, case or Arabic vowel marks. */
function words(s: string) {
  return s.toLowerCase().normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u2019`]/g, "'")
    .replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);
}

/** Share of the fix's words that were said, in order. */
function match(fix: string, heard: string) {
  const want = words(fix);
  const got = words(heard);
  if (!want.length) return 0;
  // Longest common subsequence: words in the right order count, extra words around them do not hurt.
  const dp = Array.from({ length: want.length + 1 }, () => new Array<number>(got.length + 1).fill(0));
  for (let i = 1; i <= want.length; i++) {
    for (let j = 1; j <= got.length; j++) {
      dp[i][j] = want[i - 1] === got[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[want.length][got.length] / want.length;
}

const PASS = 0.8;

export default function Drill() {
  // Opened straight from a link: wait for the saved sessions before picking what to practice.
  const { ready } = useStore();
  return ready ? <DrillBody /> : <Loading />;
}

function DrillBody() {
  const { session, issue } = useLocalSearchParams<{ session?: string; issue?: string }>();
  const router = useRouter();
  const { sessions, profile, patchProfile } = useStore();
  const { t } = useT();

  // The learner's own grammar fixes, newest first, each one once.
  const [items] = useState<Item[]>(() => {
    const pool = session ? sessions.filter((s) => s.id === session) : ownSessions(sessions);
    const seen = new Set<string>();
    const out: Item[] = [];
    // From a "next practice" tip: only the mistakes of one kind that keeps coming back.
    const kind = issue ? issue.trim().toLowerCase().replace(/[.!]+$/, '') : '';
    for (const s of pool) {
      for (const g of s.analysis.grammar) {
        if (kind && g.issue.trim().toLowerCase().replace(/[.!]+$/, '') !== kind) continue;
        const key = words(g.fix).join(' ');
        if (!key || seen.has(key) || !g.quote) continue;
        seen.add(key);
        out.push({ said: g.quote, fix: g.fix, why: g.explanation || g.issue, target: asTarget(s.target) });
      }
      if (out.length >= 10) break;
    }
    return out.slice(0, 10);
  });

  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [passed, setPassed] = useState(0);
  const [error, setError] = useState('');
  const item = items[index];
  const done = index >= items.length;

  function next() {
    tap();
    if (result && result.score >= PASS) setPassed((n) => n + 1);
    setResult(null);
    setError('');
    setIndex((i) => i + 1);
  }

  if (!items.length) {
    return (
      <Screen>
        <Header title={t('Practice your fixes')} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <Ionicons name="sparkles" size={34} color={colors.good} />
          <T w="semibold" size={17} style={{ marginTop: 10, textAlign: 'center' }}>{t('No grammar fixes to practice yet')}</T>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 6, textAlign: 'center' }}>{t('Record a practice or talk with your coach. Every fix you get will show up here to practice.')}</T>
          <Button label={t('Start practicing')} icon="mic" onPress={() => router.replace('/practice')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title={t('Practice your fixes')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        {!done ? (
          <>
            <View style={styles.progressRow}>
              <T w="semibold" size={13} color={colors.inkSoft}>{t('Fix {n} of {total}', { n: index + 1, total: items.length })}</T>
              <View style={styles.track}><View style={[styles.fill, { width: `${(index / items.length) * 100}%` }]} /></View>
            </View>
            <Card style={{ marginTop: 14 }}>
              <T w="semibold" size={12} color={colors.inkFaint}>{t('YOU SAID')}</T>
              <T size={15} color={colors.inkSoft} style={{ textDecorationLine: 'line-through', marginTop: 2 }} content>{item.said}</T>
              <T w="semibold" size={12} color={colors.good} style={{ marginTop: 14 }}>{t('NOW SAY IT RIGHT')}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
                <T w="bold" size={19} style={{ flex: 1 }} content>{item.fix}</T>
                <Speak id={`drill-${index}`} text={item.fix} target={item.target} />
              </View>
              {item.why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 8 }}>{item.why}</T> : null}
              {item.target !== 'en' ? <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>{t('Say it in {language}.', { language: langInText(targetName(item.target)) })}</T> : null}
            </Card>

            {result ? (
              <Card style={[styles.result, { borderColor: result.score >= PASS ? colors.good : colors.filler }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={result.score >= PASS ? 'checkmark-circle' : 'refresh-circle'} size={24} color={result.score >= PASS ? colors.good : colors.filler} />
                  <T w="bold" size={16} style={{ flex: 1 }}>{t(result.score >= PASS ? 'You said it right!' : 'Almost there. Try once more.')}</T>
                </View>
                <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{t('WE HEARD')}</T>
                <T size={15} content>{result.heard}</T>
              </Card>
            ) : null}

            {error ? (
              <View style={styles.error}>
                <Ionicons name="information-circle" size={18} color={colors.grammar} />
                <T size={13} style={{ flex: 1 }}>{error}</T>
              </View>
            ) : null}

            <Recorder
              key={index}
              target={item.target}
              onHeard={(heard) => { setError(''); setResult({ heard, score: match(item.fix, heard) }); tap(match(item.fix, heard) >= PASS ? 'success' : 'light'); }}
              onError={setError}
              ensureConsent={() => ensureAiConsent(profile, patchProfile)}
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <Button label={t(index === items.length - 1 ? 'Finish' : result && result.score >= PASS ? 'Next fix' : 'Skip')} icon={result && result.score >= PASS ? 'arrow-forward' : 'play-skip-forward'} variant={result && result.score >= PASS ? 'primary' : 'secondary'} onPress={next} style={{ flex: 1 }} />
            </View>
          </>
        ) : (
          <Card style={{ alignItems: 'center', paddingVertical: 28, marginTop: 10 }}>
            <View style={styles.doneIcon}><Ionicons name="trophy" size={34} color={colors.gold} /></View>
            <T w="bold" size={20} style={{ marginTop: 12, textAlign: 'center' }}>{t('Practice done!')}</T>
            <T size={15} color={colors.inkSoft} style={{ marginTop: 6, textAlign: 'center' }}>{t('You said {n} of {total} fixes right.', { n: passed, total: items.length })}</T>
            <T size={13} color={colors.inkFaint} style={{ marginTop: 6, textAlign: 'center' }}>{t('Saying the right form out loud a few times is how it starts to come out on its own.')}</T>
            <Button label={t('Practice again')} icon="refresh" onPress={() => { setIndex(0); setPassed(0); setResult(null); }} style={{ marginTop: 18, alignSelf: 'stretch' }} />
            <Button label={t('Done')} variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={{ marginTop: 10, alignSelf: 'stretch' }} />
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}

function Speak({ id, text, target }: { id: string; text: string; target: Target }) {
  const ready = useVoiceReady(target);
  return ready ? <ListenButton id={id} text={text} target={target} compact /> : null;
}

/** Tap to say the fix, tap again to check it. */
function Recorder({ target, onHeard, onError, ensureConsent }: { target: Target; onHeard: (text: string) => void; onError: (s: string) => void; ensureConsent: () => Promise<boolean> }) {
  const { t } = useT();
  const recorder = useAudioRecorder(PRESET as any);
  const [recording, setRecording] = useState(false);
  useMicHold(recording); // the Live Coach stands aside while this records
  const [checking, setChecking] = useState(false);
  const [denied, setDenied] = useState(false);
  const busy = useRef(false);
  const recordingNow = useRef(false);
  useEffect(() => { recordingNow.current = recording; }, [recording]);
  // Only the halo follows the loudness; the button redraws once a second while recording.
  const meter = useRecorderMeter(recorder, recording);
  const seconds = meter.status.seconds;

  useEffect(() => {
    if (recording && seconds >= MAX_SEC) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && recordingNow.current) stop(true);
    });
    return () => { sub.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    if (busy.current) return;
    busy.current = true;
    onError('');
    stopSpeaking();
    meter.reset();
    try {
      if (!(await ensureConsent())) return;
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setDenied(true);
        onError(t('Lango needs microphone access to hear you practice.'));
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      tap('medium');
    } catch {
      onError(t(Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.'));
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
      setRecording(false);
      if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = recorder.uri;
      if (cancel || !uri) return;
      if (duration < 1) return onError(t('That was very short. Hold on a moment longer next time.'));
      setChecking(true);
      const res = await transcribe(uri, target, true);
      if (!res.text.trim()) return onError(t('We could not hear enough speech. Try again a little closer to the mic.'));
      onHeard(res.text.trim());
    } catch (e) {
      onError(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      setChecking(false);
      busy.current = false;
    }
  }

  return (
    <View style={{ alignItems: 'center', marginTop: 26 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[styles.halo, { transform: [{ scale: recording ? grow(meter.level, 0.35) : 1 }], opacity: recording ? 1 : 0 }]} />
        <Pressable
          onPress={() => (recording ? stop() : start())}
          disabled={checking}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: checking ? 0.6 : 1 })}
          accessibilityRole="button"
          accessibilityLabel={t(recording ? 'Stop recording' : 'Start recording')}
        >
          <LinearGradient colors={recording ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
            {checking ? <ActivityIndicator color={colors.white} /> : <Ionicons name={recording ? 'stop' : 'mic'} size={36} color={colors.white} />}
          </LinearGradient>
        </Pressable>
      </View>
      <T size={13} color={colors.inkSoft} style={{ marginTop: 10, textAlign: 'center' }}>
        {checking ? t('Checking...') : recording ? `${fmtTime(seconds)}  ${t('Tap to check')}` : t('Tap the mic and say the right version')}
      </T>
      {denied && Platform.OS !== 'web' ? (
        <Pressable onPress={() => Linking.openSettings()} style={{ marginTop: 8, padding: 6 }} accessibilityRole="button">
          <T w="semibold" size={13} color={colors.brand}>{t('Open settings')}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  progressRow: { gap: 8 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.good },
  result: { marginTop: 14, borderWidth: 1.5 },
  error: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 14, backgroundColor: colors.grammarSoft, borderRadius: radius.md, padding: 12 },
  halo: { position: 'absolute', width: 112, height: 112, borderRadius: 56, backgroundColor: colors.brandSoft },
  mic: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', ...shadow },
  doneIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' },
});
