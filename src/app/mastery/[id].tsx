// Paragraph Mastery: hear each mistake in your own recording, practice every correction with your own
// voice, then read the whole paragraph again while Lango listens and confirms each correction it hears.
// Everything is saved inside the original session; no new session is added to the history.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import { grow, useRecorderMeter } from '@/lib/recorderMeter';
import { Button, Card, Header, Screen, T, fmtDate, fmtTime, tap } from '@/components/ui';
import { ClipButton, FullPlayer, HintBox, LiveDot, Marked, Pop, type Tone } from '@/components/MasteryParts';
import { useStore } from '@/lib/store';
import { useT } from '@/lib/useT';
import { colors, radius, shadow, gradients } from '@/lib/theme';
import { ltr, tr } from '@/lib/i18n';
import { asTarget, type Target } from '@/lib/target';
import { FriendlyError, transcribe, transcribeData, type Transcript } from '@/lib/api';
import { ensureAiConsent } from '@/lib/consent';
import { endTake, startTake } from '@/lib/recording';
import { stopSpeaking } from '@/lib/voice';
import { stopClip } from '@/lib/playback';
import { keepAudio, keepBlob, loadWords } from '@/lib/audioStore';
import { useLiveCapture, type Piece as LivePiece } from '@/lib/liveCapture';
import {
  HINT_AFTER, LiveTracker, allPracticed, checkAttempt, markFix, markMistakes, markSentence, markText, newMastery, stitch, changeOf,
  type Chunk, type LiveState, type Verdict,
} from '@/lib/mastery';
import type { Mastery, MasteryAttempt, MasteryItem, Session } from '@/lib/types';

const PRACTICE_MAX = 60;
const READ_MAX = 180;
const READ_MIN = 3;
/** A phone WAV longer than this is too large to send in one request, so the live pieces are joined instead. */
const FULL_WAV_MAX_SEC = 95;

const PRESET = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

type View_ = 'fixes' | 'read' | 'result' | 'compare';

export default function MasteryScreen() {
  const { id, view: asked } = useLocalSearchParams<{ id: string; view?: string }>();
  const router = useRouter();
  const { sessions, updateSession } = useStore();
  const { t } = useT();
  const s = sessions.find((x) => x.id === id);
  const target = asTarget(s?.target);
  const m = s?.mastery;

  // Start Paragraph Mastery the first time: the corrections are saved with the session.
  const [noItems, setNoItems] = useState(false);
  useEffect(() => {
    if (!s || s.mastery) return;
    let live = true;
    loadWords(s.id).then((words) => {
      if (!live) return;
      const fresh = newMastery(s, words);
      if (fresh) updateSession(s.id, { mastery: fresh });
      else setNoItems(true);
    });
    return () => {
      live = false;
    };
  }, [s, updateSession]);

  // Always change the latest saved state, never a stale copy from an earlier render.
  const latest = useRef<Mastery | undefined>(m);
  useEffect(() => {
    latest.current = m;
  }, [m]);
  const save = useCallback(
    async (fn: (m: Mastery) => Mastery) => {
      const cur = latest.current;
      if (!s || !cur) return;
      const next = { ...fn(cur), updatedAt: Date.now() };
      latest.current = next;
      await updateSession(s.id, { mastery: next });
    },
    [s, updateSession],
  );

  const firstView: View_ = asked === 'compare' || asked === 'result' || asked === 'read' || asked === 'fixes' ? asked : m?.masteredAt ? 'result' : m && allPracticed(m) ? 'read' : 'fixes';
  // The starting step is picked once; after that only the learner moves between steps.
  const [view, setView] = useState<View_ | null>(null);
  if (m && view === null) setView(firstView);
  const shown: View_ = view ?? firstView;
  const go = (v: View_) => {
    stopClip();
    setView(v);
  };

  const back = () => {
    stopClip();
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/session/[id]', params: { id: String(id) } });
  };

  if (!s || noItems || (s && s.source !== 'voice')) {
    return (
      <Screen>
        <Header title={t('Paragraph Mastery')} onBack={back} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17} style={{ textAlign: 'center' }}>{t(s ? 'There are no grammar mistakes to practice in this session.' : 'This session is no longer here')}</T>
          <Button label={t('Back')} onPress={back} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }
  if (!m) {
    return (
      <Screen>
        <Header title={t('Paragraph Mastery')} onBack={back} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title={t('Paragraph Mastery')} onBack={back} />
      <Stepper view={shown} m={m} onGo={go} />
      {shown === 'fixes' ? <FixesView s={s} m={m} target={target} save={save} onNext={() => go('read')} /> : null}
      {shown === 'read' ? <ReadView s={s} m={m} target={target} save={save} onDone={() => go('result')} onBackToFixes={() => go('fixes')} /> : null}
      {shown === 'result' ? <ResultView s={s} m={m} onAgain={() => go('read')} onCompare={() => go('compare')} onFixes={() => go('fixes')} /> : null}
      {shown === 'compare' ? <CompareView s={s} m={m} onAgain={() => go('read')} /> : null}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Steps                                                                */
/* ------------------------------------------------------------------ */

function Stepper({ view, m, onGo }: { view: View_; m: Mastery; onGo: (v: View_) => void }) {
  const { t } = useT();
  const practiced = m.items.filter((i) => i.practice).length;
  const steps: { v: View_; label: string; ok: boolean; open: boolean }[] = [
    { v: 'fixes', label: t('Fix each mistake'), ok: practiced === m.items.length, open: true },
    { v: 'read', label: t('Read it all'), ok: !!m.masteredAt, open: practiced === m.items.length },
    { v: 'compare', label: t('Hear the difference'), ok: false, open: m.attempts.length > 0 },
  ];
  return (
    <View style={styles.stepper} accessibilityRole="tablist">
      {steps.map((st, i) => {
        const on = view === st.v || (view === 'result' && st.v === 'read');
        return (
          <Pressable
            key={st.v}
            disabled={!st.open}
            onPress={() => onGo(st.v)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: !st.open }}
            style={[styles.step, on ? { backgroundColor: colors.ink } : null, !st.open ? { opacity: 0.45 } : null]}
          >
            <View style={[styles.stepNum, { backgroundColor: st.ok ? colors.good : on ? colors.white : colors.line }]}>
              {st.ok ? <Ionicons name="checkmark" size={12} color={colors.white} /> : !st.open ? <Ionicons name="lock-closed" size={10} color={colors.inkSoft} /> : <T w="bold" size={11} color={on ? colors.ink : colors.inkSoft}>{ltr(String(i + 1))}</T>}
            </View>
            <T w="semibold" size={11} color={on ? colors.white : colors.inkSoft} numberOfLines={2} style={{ flexShrink: 1, lineHeight: 14 }}>{st.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Recording one practice attempt                                       */
/* ------------------------------------------------------------------ */

function useOneTake(maxSec: number) {
  const { profile, patchProfile } = useStore();
  const recorder = useAudioRecorder(PRESET as any);
  const [on, setOn] = useState(false);
  // Only the halo follows the loudness; the screen redraws once a second while recording.
  const meter = useRecorderMeter(recorder, on, 150);
  const { durationMs } = meter;
  const [problem, setProblem] = useState<{ message: string; permission?: boolean } | null>(null);
  const busy = useRef(false);
  const onRef = useRef(false);

  const start = useCallback(async () => {
    if (busy.current) return false;
    busy.current = true;
    setProblem(null);
    try {
      if (!(await ensureAiConsent(profile, patchProfile))) return false;
      stopSpeaking();
      stopClip();
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setProblem({ message: 'Lango needs microphone access to hear you practice.', permission: true });
        return false;
      }
      await startTake(recorder, maxSec);
      onRef.current = true;
      setOn(true);
      tap('medium');
      return true;
    } catch {
      setProblem({ message: Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.' });
      return false;
    } finally {
      busy.current = false;
    }
  }, [profile, patchProfile, recorder, maxSec]);

  const stop = useCallback(async (): Promise<{ uri: string; duration: number } | null> => {
    if (!onRef.current) return null;
    onRef.current = false;
    const duration = durationMs() / 1000;
    try {
      await endTake(recorder);
    } catch {}
    setOn(false);
    tap('medium');
    return recorder.uri ? { uri: recorder.uri, duration } : null;
  }, [recorder, durationMs]);

  // Leaving the screen turns the mic off and keeps nothing.
  useEffect(() => () => {
    if (onRef.current) endTake(recorder).catch(() => {});
  }, [recorder]);

  return { on, seconds: meter.status.seconds, level: meter.level, start, stop, problem, setProblem };
}

/* ------------------------------------------------------------------ */
/* Step 1: every mistake                                                */
/* ------------------------------------------------------------------ */

type Attempt = { item: string; uri: string; text: string; verdict: Verdict };

function FixesView({ s, m, target, save, onNext }: { s: Session; m: Mastery; target: Target; save: (fn: (m: Mastery) => Mastery) => Promise<void>; onNext: () => void }) {
  const { t } = useT();
  const take = useOneTake(PRACTICE_MAX);
  const firstOpen = m.items.find((i) => !i.practice)?.id ?? m.items[0].id;
  const [open, setOpen] = useState<string>(firstOpen);
  const [recFor, setRecFor] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const practiced = m.items.filter((i) => i.practice).length;
  const all = practiced === m.items.length;

  // Stop the clock at the limit.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    if (take.on && take.seconds >= PRACTICE_MAX) finishRef.current();
  }, [take.on, take.seconds]);

  async function begin(it: MasteryItem) {
    setAttempt(null);
    if (await take.start()) setRecFor(it.id);
  }

  async function finish() {
    const it = m.items.find((i) => i.id === recFor);
    const rec = await take.stop();
    setRecFor(null);
    if (!it || !rec) return;
    if (rec.duration < 1) return take.setProblem({ message: 'That was too short. Hold on for a second after you finish speaking.' });
    setChecking(it.id);
    try {
      const heard = await transcribe(rec.uri, target, true);
      const { verdict } = checkAttempt(it, heard);
      setAttempt({ item: it.id, uri: rec.uri, text: heard.text, verdict });
      if (verdict === 'correct') {
        tap('success');
        const audio = await keepAudio(`${s.id}-p-${it.id}-${Date.now().toString(36)}`, rec.uri, 'audio/m4a', rec.duration);
        await save((cur) => ({
          ...cur,
          items: cur.items.map((x) => (x.id === it.id ? { ...x, tries: x.tries + 1, misses: 0, practice: { audio, text: heard.text, at: Date.now() } } : x)),
        }));
      } else {
        await save((cur) => ({ ...cur, items: cur.items.map((x) => (x.id === it.id ? { ...x, tries: x.tries + 1, misses: x.misses + 1 } : x)) }));
      }
    } catch (e) {
      take.setProblem({ message: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.' });
    } finally {
      setChecking(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.wrap}>
        <T w="bold" size={22}>{t('Fix each mistake')}</T>
        <T size={14} color={colors.inkSoft} style={{ marginBottom: 6 }}>{t('Hear what you said, see the correction, then say it right with your own voice.')}</T>
        <View style={styles.progressRow} accessibilityLiveRegion="polite">
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${(practiced / m.items.length) * 100}%` }]} /></View>
          <T w="semibold" size={13} color={colors.inkSoft}>{t('{n} of {total} practiced', { n: practiced, total: m.items.length })}</T>
        </View>
        {!s.audio ? (
          <View style={styles.note}>
            <Ionicons name="information-circle" size={18} color={colors.inkSoft} />
            <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('The recording of this session is not on this device, so its mistakes cannot be played back. Sessions recorded before this update were not kept.')}</T>
          </View>
        ) : null}

        {m.items.map((it, i) => (
          <FixCard
            key={it.id}
            s={s}
            it={it}
            n={i + 1}
            total={m.items.length}
            open={open === it.id}
            onOpen={() => { if (!take.on) setOpen(it.id); }}
            recording={recFor === it.id}
            otherRecording={take.on && recFor !== it.id}
            checking={checking === it.id}
            seconds={take.seconds}
            level={take.level}
            attempt={attempt?.item === it.id ? attempt : null}
            onRecord={() => (recFor === it.id ? finish() : begin(it))}
            onNext={() => {
              const next = m.items.find((x, j) => j > i && !x.practice) || m.items.find((x) => !x.practice);
              if (next) setOpen(next.id);
            }}
          />
        ))}

        {take.problem ? <Problem message={take.problem.message} permission={take.problem.permission} /> : null}

        <View style={{ marginTop: 18 }}>
          {all ? (
            <Pop>
              <Card style={{ alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: colors.good }}>
                <Ionicons name="lock-open" size={26} color={colors.good} />
                <T w="bold" size={17} style={{ textAlign: 'center' }}>{t('Final challenge unlocked')}</T>
                <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('Now read your whole paragraph again, with every correction.')}</T>
                <Button label={t('Read the whole paragraph')} icon="arrow-forward" onPress={onNext} style={{ alignSelf: 'stretch', marginTop: 8 }} />
              </Card>
            </Pop>
          ) : (
            <View style={styles.lockedRow}>
              <Ionicons name="lock-closed" size={16} color={colors.inkFaint} />
              <T size={13} color={colors.inkFaint} style={{ flex: 1 }}>{t('Practice every correction to unlock the final challenge.')}</T>
            </View>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const VERDICT_TEXT: Record<Verdict, string> = {
  correct: 'You said it right.',
  mixed: 'You said the correction, but the mistake came back too. Say only the corrected version.',
  old: 'That was the original version. Try once more with the correction.',
  unclear: 'Lango could not hear that clearly enough to be sure. Try again a little closer to the mic.',
  missing: 'Lango did not hear the corrected words. Read the correction above and try again.',
};

function FixCard(props: {
  s: Session; it: MasteryItem; n: number; total: number; open: boolean; onOpen: () => void; recording: boolean; otherRecording: boolean; checking: boolean;
  seconds: number; level: Animated.Value; attempt: Attempt | null; onRecord: () => void; onNext: () => void;
}) {
  const { s, it, n, total, open, recording, checking, attempt } = props;
  const { t } = useT();
  const done = !!it.practice;
  const [side, setSide] = useState<'before' | 'after'>('after');
  const clip = it.clip;

  if (!open) {
    return (
      <Pressable onPress={props.onOpen} accessibilityRole="button" accessibilityLabel={`${t('Mistake {n} of {total}', { n, total })}: ${it.quote}`} style={[styles.fixClosed, shadow]}>
        <View style={[styles.badge, { backgroundColor: done ? colors.good : colors.grammarSoft }]}>
          {done ? <Ionicons name="checkmark" size={15} color={colors.white} /> : <T w="bold" size={13} color={colors.grammar}>{ltr(String(n))}</T>}
        </View>
        <T content size={14} numberOfLines={1} style={{ flex: 1 }}>{done ? it.fix : it.quote}</T>
        <Ionicons name="chevron-down" size={18} color={colors.inkFaint} />
      </Pressable>
    );
  }

  return (
    <Card style={{ marginTop: 12, gap: 12, borderWidth: done ? 1.5 : 0, borderColor: colors.good }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={[styles.badge, { backgroundColor: done ? colors.good : colors.grammarSoft }]}>
          {done ? <Ionicons name="checkmark" size={15} color={colors.white} /> : <T w="bold" size={13} color={colors.grammar}>{ltr(String(n))}</T>}
        </View>
        <T w="semibold" size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('Mistake {n} of {total}', { n, total })}</T>
        {it.issue ? <T w="semibold" size={12} color={colors.grammar} numberOfLines={1} style={{ flexShrink: 1 }}>{it.issue}</T> : null}
      </View>

      {/* What you said, exactly as transcribed, with the wrong words in red. */}
      <View>
        <T w="semibold" size={12} color={colors.inkSoft}>{t('WHAT YOU SAID')}</T>
        <Marked pieces={markSentence(it)} toneOf={() => 'mistake'} />
        {s.audio && clip ? (
          <ClipButton id={`orig-${it.id}`} audio={s.audio} start={clip.start} end={clip.end} label={t(clip.precise ? 'Hear what you said' : 'Hear this part of your recording')} color={colors.grammar} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
        ) : s.audio && !clip ? (
          <T size={12} color={colors.inkFaint} style={{ marginTop: 6 }}>{t('Lango could not find this sentence in the recording, so there is no clip to play.')}</T>
        ) : null}
      </View>

      <View>
        <T w="semibold" size={12} color={colors.inkSoft}>{t('THE CORRECTION')}</T>
        <Marked pieces={markFix(it)} toneOf={() => 'fix'} />
        {it.explanation ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{it.explanation}</T> : null}
      </View>

      {/* Before and after, once it has been practiced. */}
      {done ? (
        <View style={{ gap: 8 }}>
          <T w="semibold" size={12} color={colors.inkSoft}>{t('BEFORE AND AFTER')}</T>
          <View style={styles.seg} accessibilityRole="tablist">
            {(['before', 'after'] as const).map((k) => (
              <Pressable key={k} onPress={() => { stopClip(); setSide(k); }} accessibilityRole="tab" accessibilityState={{ selected: side === k }} style={[styles.segBtn, side === k ? { backgroundColor: k === 'before' ? colors.grammar : colors.good } : null]}>
                <T w="semibold" size={13} color={side === k ? colors.white : colors.inkSoft}>{t(k === 'before' ? 'Before' : 'After')}</T>
              </Pressable>
            ))}
          </View>
          {side === 'before' ? (
            <View style={{ gap: 6 }}>
              <T content size={14}>{it.sentence}</T>
              {s.audio && clip ? <ClipButton id={`ba-b-${it.id}`} audio={s.audio} start={clip.start} end={clip.end} label={t('Play the original')} color={colors.grammar} style={{ alignSelf: 'flex-start' }} /> : <T size={12} color={colors.inkFaint}>{t('No original clip for this one.')}</T>}
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <T content size={14}>{it.practice!.text}</T>
              <ClipButton id={`ba-a-${it.id}`} audio={it.practice!.audio} label={t('Play your practice')} color={colors.good} style={{ alignSelf: 'flex-start' }} />
            </View>
          )}
        </View>
      ) : null}

      {/* Practice. */}
      <View style={styles.practiceRow}>
        <Pressable
          onPress={props.onRecord}
          disabled={checking || props.otherRecording}
          accessibilityRole="button"
          accessibilityLabel={t(recording ? 'Stop recording' : done ? 'Practice again' : 'Record the corrected sentence')}
          style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: props.otherRecording ? 0.4 : 1 }]}
        >
          <Animated.View style={[styles.halo, { transform: [{ scale: recording ? grow(props.level, 0.35) : 1 }], opacity: recording ? 1 : 0 }]} />
          <LinearGradient colors={recording ? gradients.recording : gradients.mic} style={styles.micSmall}>
            <Ionicons name={checking ? 'hourglass' : recording ? 'stop' : 'mic'} size={26} color={colors.white} />
          </LinearGradient>
        </Pressable>
        <View style={{ flex: 1 }}>
          <T w="semibold" size={14}>
            {checking ? t('Checking what you said...') : recording ? ltr(`${fmtTime(props.seconds)}`) + ' · ' + t('Listening... tap to finish') : done ? t('Practice again') : t('Say the corrected sentence')}
          </T>
          {!recording && !checking ? <T size={12} color={colors.inkSoft}>{t('Your recording is checked by what Lango hears, word by word.')}</T> : null}
        </View>
      </View>

      {attempt && !recording && !checking ? (
        <View style={[styles.verdict, { backgroundColor: attempt.verdict === 'correct' ? colors.goodSoft : attempt.verdict === 'unclear' ? colors.goldSoft : colors.grammarSoft }]} accessibilityLiveRegion="polite">
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Ionicons name={attempt.verdict === 'correct' ? 'checkmark-circle' : attempt.verdict === 'unclear' ? 'help-circle' : 'refresh-circle'} size={20} color={attempt.verdict === 'correct' ? colors.good : attempt.verdict === 'unclear' ? colors.goldInk : colors.grammar} />
            <T w="semibold" size={14} style={{ flex: 1 }}>{t(VERDICT_TEXT[attempt.verdict])}</T>
          </View>
          <T size={12} color={colors.inkSoft} style={{ marginTop: 6 }}>{t('Lango heard:')}</T>
          <T content size={14}>{attempt.text || '…'}</T>
          <ClipButton id={`try-${it.id}-${attempt.uri}`} uri={attempt.uri} label={t('Play my attempt')} color={colors.violet2} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
          {attempt.verdict === 'correct' ? <Button label={t('Next mistake')} variant="secondary" icon="arrow-forward" onPress={props.onNext} style={{ marginTop: 10 }} /> : null}
        </View>
      ) : null}

      {/* Smart hints: offered after two unsuccessful tries, never shown on their own. */}
      {it.misses >= HINT_AFTER && !recording && !checking ? <HintBox item={it} /> : null}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: the whole paragraph, live                                    */
/* ------------------------------------------------------------------ */

function ReadView({ s, m, target, save, onDone, onBackToFixes }: { s: Session; m: Mastery; target: Target; save: (fn: (m: Mastery) => Mastery) => Promise<void>; onDone: () => void; onBackToFixes: () => void }) {
  const { t } = useT();
  const { profile, patchProfile } = useStore();
  const ready = allPracticed(m);
  const tracker = useRef<LiveTracker | null>(null);
  const chunks = useRef<Chunk[]>([]);
  const jobs = useRef<Promise<void>[]>([]);
  const failed = useRef(0);
  const [snap, setSnap] = useState<{ state: Record<string, LiveState>; current: number } | null>(null);
  const [checkingN, setCheckingN] = useState(0);
  const [slow, setSlow] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'live' | 'final'>('idle');
  const [problem, setProblem] = useState<{ message: string; permission?: boolean } | null>(null);
  const [justDone, setJustDone] = useState<string[]>([]);

  const onPiece = useCallback(
    (p: LivePiece) => {
      const tk = tracker.current;
      if (!tk) return;
      setCheckingN((c) => c + 1);
      const job = transcribeData(p.audio, p.mime, target)
        .then((res) => {
          if (tracker.current !== tk) return;
          const chunk: Chunk = { t0: p.t0, t1: p.t1, text: res.text || '', segments: res.segments || [], words: res.words };
          chunks.current.push(chunk);
          const newly = tk.feed(chunk);
          if (newly.length) {
            tap('success');
            setJustDone((d) => [...d, ...newly]);
          }
          setSnap({ state: { ...tk.state }, current: tk.current });
        })
        .catch(() => {
          failed.current += 1;
          setSlow(true);
        })
        .finally(() => setCheckingN((c) => c - 1));
      jobs.current.push(job);
    },
    [target],
  );
  const cap = useLiveCapture(onPiece);
  // Phones on an app build without the audio stream record the usual way and are checked at the end.
  const plain = useOneTake(READ_MAX);
  const liveOk = cap.supported;
  const recording = liveOk ? cap.live : plain.on;
  const seconds = liveOk ? Math.floor(cap.seconds) : plain.seconds;
  const level = liveOk ? cap.level : plain.level;

  const start = async () => {
    if (!ready || phase !== 'idle') return;
    setProblem(null);
    tracker.current = new LiveTracker(s.transcript, m.items);
    chunks.current = [];
    jobs.current = [];
    failed.current = 0;
    setSnap({ state: { ...tracker.current.state }, current: -1 });
    setJustDone([]);
    setSlow(false);
    if (!liveOk) {
      if (await plain.start()) setPhase('live');
      return;
    }
    try {
      if (!(await ensureAiConsent(profile, patchProfile))) return;
      stopSpeaking();
      stopClip();
      if (Platform.OS !== 'web') {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) return setProblem({ message: 'Lango needs microphone access to hear you practice.', permission: true });
      }
      await cap.start();
      tap('medium');
      setPhase('live');
    } catch {
      setProblem({ message: Platform.OS === 'web' ? 'Your browser blocked the microphone. Allow it in the address bar and try again.' : 'Could not start the microphone. Please try again.' });
    }
  };

  const finish = async () => {
    const tk = tracker.current;
    if (!tk || phase !== 'live') return;
    setPhase('final');
    const take = liveOk ? await cap.stop() : await plain.stop().then((r) => (r ? { uri: r.uri, mime: 'audio/m4a', duration: r.duration, blob: undefined as Blob | undefined } : null));
    if (!take) {
      setPhase('idle');
      return setProblem({ message: 'The recording did not save. Please try again.' });
    }
    if (take.duration < READ_MIN) {
      tracker.current = null;
      setPhase('idle');
      return setProblem({ message: tr('Talk for at least {n} seconds so there is something to coach.', { n: READ_MIN }) });
    }
    await Promise.allSettled(jobs.current);
    // One more check of the complete recording: it hears every word in full context.
    let full: Transcript | null = null;
    const tooBig = take.mime === 'audio/wav' && take.duration > FULL_WAV_MAX_SEC;
    if (!tooBig) {
      try {
        full = await transcribe(take.uri, target, true);
      } catch {}
    }
    if (full?.text) {
      const newly = tk.feed({ t0: 0, t1: take.duration, text: full.text, segments: full.segments || [], words: full.words });
      if (newly.length) setJustDone((d) => [...d, ...newly]);
    }
    const heardAnything = !!full?.text || chunks.current.some((c) => c.text);
    if (!heardAnything) {
      tracker.current = null;
      setPhase('idle');
      return setProblem({ message: 'Lango could not check your reading. Check your connection and try again.' });
    }
    const at = Date.now();
    const audio = take.blob ? await keepBlob(`${s.id}-read-${at.toString(36)}`, take.blob, take.duration) : await keepAudio(`${s.id}-read-${at.toString(36)}`, take.uri, take.mime, take.duration);
    const verified = tk.verified();
    const attempt: MasteryAttempt = {
      at,
      text: full?.text || stitch(chunks.current),
      segments: full?.segments || [],
      ...(full?.text ? null : { stitched: true }),
      duration: take.duration,
      audio,
      verified,
      unsure: tk.unsure(),
    };
    const allDone = verified.length === m.items.length;
    if (allDone) tap('success');
    await save((cur) => ({
      ...cur,
      attempts: [...cur.attempts, attempt],
      items: cur.items.map((x) => (verified.includes(x.id) ? x : { ...x, paragraphMisses: (x.paragraphMisses || 0) + 1 })),
      ...(allDone && !cur.masteredAt ? { masteredAt: at } : null),
    }));
    tracker.current = null;
    setPhase('idle');
    onDone();
  };

  // Stop at the time limit.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    if (phase === 'live' && seconds >= READ_MAX) finishRef.current();
  }, [phase, seconds]);

  const state = snap?.state || {};
  const toneOf = (p: { item?: string }): Tone => {
    const st = phase === 'idle' ? 'pending' : state[p.item || ''] || 'pending';
    return st === 'done' ? 'done' : st === 'unsure' ? 'unsure' : st === 'old' ? 'old' : 'pending';
  };
  const pieces = useMemo(() => markMistakes(s.transcript, m.items), [s.transcript, m.items]);
  // Once a correction is confirmed the paragraph shows the corrected words; a removed word is struck through.
  const fixed = useMemo(() => {
    const out: Record<string, { text: string; strike?: boolean }> = {};
    for (const it of m.items) {
      const c = changeOf(it.quote, it.fix);
      if (!c) continue;
      const words = markFix(it).filter((p) => p.changed).map((p) => p.text.trim()).join(' ');
      out[it.id] = c.coreAfter.length && words ? { text: words } : { text: '', strike: true };
    }
    return out;
  }, [m.items]);
  const swap = (p: { item?: string; text: string }) => {
    if (phase === 'idle' || state[p.item || ''] !== 'done') return null;
    const f = fixed[p.item || ''];
    return f ? (f.strike ? { text: p.text.trim(), strike: true } : f) : null;
  };
  // The sentence the reader is on, as worked out from the words heard.
  const sentences = useMemo(() => {
    const out: { start: number; end: number }[] = [];
    const re = /[^.!?\u061F\u06D4\n]+[.!?\u061F\u06D4]*/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(s.transcript))) if (mm[0].trim()) out.push({ start: mm.index, end: mm.index + mm[0].length });
    return out;
  }, [s.transcript]);
  const pieceStarts = useMemo(() => pieces.reduce<number[]>((acc, p, i) => [...acc, i ? acc[i - 1] + pieces[i - 1].text.length : 0], []), [pieces]);
  const cur = phase !== 'idle' && snap && snap.current >= 0 ? sentences[snap.current] : null;
  // Long paragraphs: keep the sentence Lango last heard on screen. It moves only when words are heard.
  const scroller = useRef<ScrollViewInstance>(null);
  const card = useRef({ y: 0, h: 0 });
  const curStart = cur?.start ?? -1;
  useEffect(() => {
    if (curStart < 0 || !card.current.h) return;
    const y = card.current.y + card.current.h * (curStart / Math.max(1, s.transcript.length)) - 140;
    scroller.current?.scrollTo({ y: Math.max(0, y), animated: true });
  }, [curStart, s.transcript.length]);
  const lit = (p: (typeof pieces)[number]) => {
    if (!cur) return false;
    const st = pieceStarts[pieces.indexOf(p)];
    return st >= cur.start && st < cur.end;
  };

  const doneN = Object.values(state).filter((x) => x === 'done').length;
  const hintItems = m.items.filter((it) => (it.paragraphMisses || 0) >= HINT_AFTER && state[it.id] !== 'done');

  if (!ready) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.wrap}>
          <Card style={{ alignItems: 'center', gap: 8 }}>
            <Ionicons name="lock-closed" size={26} color={colors.inkFaint} />
            <T w="semibold" size={16} style={{ textAlign: 'center' }}>{t('Practice every correction to unlock the final challenge.')}</T>
            <Button label={t('Back to the mistakes')} variant="secondary" onPress={onBackToFixes} style={{ alignSelf: 'stretch' }} />
          </Card>
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroller} contentContainerStyle={[styles.page, { paddingBottom: 190 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.wrap}>
          <T w="bold" size={22}>{t("Now it's your turn.")}</T>
          <T size={14} color={colors.inkSoft} style={{ marginBottom: 12 }}>
            {t('Read the entire paragraph again. Remember what you practiced and correct every highlighted mistake.')}
          </T>

          <View onLayout={(e) => { card.current = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; }}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <LiveDot on={recording} />
              <T w="semibold" size={13} color={recording ? colors.grammar : colors.inkSoft} style={{ flex: 1 }} accessibilityLiveRegion="polite">
                {phase === 'final' ? t('Checking your whole recording...') : recording ? (liveOk ? t('Listening live') : t('Recording')) : t('Ready when you are')}
              </T>
              <T w="bold" size={13} color={colors.good}>{t('{n} of {total}', { n: doneN, total: m.items.length })}</T>
            </View>
            <Marked pieces={pieces} toneOf={toneOf} size={17} highlight={lit} swap={swap} />
          </Card>
          </View>

          {/* Phrases, with a pop as each one is confirmed. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {m.items.map((it) => {
              const st = phase === 'idle' ? 'pending' : state[it.id] || 'pending';
              const chip = (
                <View style={[styles.phrase, st === 'done' ? { backgroundColor: colors.goodSoft, borderColor: colors.good } : st === 'unsure' ? { backgroundColor: colors.goldSoft, borderColor: colors.gold } : null]}>
                  <Ionicons name={st === 'done' ? 'checkmark-circle' : st === 'unsure' ? 'help-circle' : st === 'old' ? 'close-circle' : 'ellipse-outline'} size={15} color={st === 'done' ? colors.good : st === 'unsure' ? colors.goldInk : colors.grammar} />
                  <T content size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{st === 'done' ? it.fix : it.quote}</T>
                </View>
              );
              return justDone.includes(it.id) ? <Pop key={it.id + '-done'}>{chip}</Pop> : <View key={it.id}>{chip}</View>;
            })}
          </View>

          {phase !== 'idle' ? (
            <T size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>
              {liveOk
                ? t('Lango checks what you say every few seconds, so a phrase turns green a moment after you say it. A phrase only turns green when Lango clearly hears the correction.')
                : t('Live checking is not available in this version of the app. Lango will check every phrase when you finish.')}
            </T>
          ) : null}
          {slow && phase !== 'idle' ? <T size={12} color={colors.goldInk} style={{ marginTop: 6 }}>{t('Your connection is slow, so some live checks were missed. Lango will check the full recording when you finish.')}</T> : null}
          {checkingN > 0 && phase === 'live' ? <T size={12} color={colors.inkFaint} style={{ marginTop: 4 }}>{t('Checking...')}</T> : null}

          {problem ? <Problem message={problem.message} permission={problem.permission} /> : null}

          {phase === 'idle' && hintItems.length ? (
            <View style={{ marginTop: 16, gap: 10 }}>
              <T w="semibold" size={13} color={colors.inkSoft}>{t('Still tricky')}</T>
              {hintItems.map((it) => (
                <View key={it.id} style={{ gap: 6 }}>
                  <T content size={14}>{it.quote}</T>
                  <HintBox item={it} />
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.dock}>
        <Pressable
          onPress={() => (phase === 'live' ? finish() : start())}
          disabled={phase === 'final'}
          accessibilityRole="button"
          accessibilityLabel={t(phase === 'live' ? 'Stop recording' : 'Start reading')}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
        >
          <Animated.View style={[styles.haloBig, { transform: [{ scale: recording ? grow(level, 0.3) : 1 }], opacity: recording ? 1 : 0 }]} />
          <LinearGradient colors={recording ? gradients.recording : gradients.mic} style={styles.micBig}>
            <Ionicons name={phase === 'final' ? 'hourglass' : recording ? 'stop' : 'mic'} size={34} color={colors.white} />
          </LinearGradient>
        </Pressable>
        <T w="bold" size={18} style={{ fontVariant: ['tabular-nums'], marginTop: 6 }}>{ltr(`${fmtTime(phase === 'idle' ? 0 : seconds)} / ${fmtTime(READ_MAX)}`)}</T>
        <T size={12} color={colors.inkSoft}>{t(phase === 'live' ? 'Tap when you finish the paragraph' : phase === 'final' ? 'One moment...' : 'Tap the mic and start reading')}</T>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Result                                                               */
/* ------------------------------------------------------------------ */

function ResultView({ s, m, onAgain, onCompare, onFixes }: { s: Session; m: Mastery; onAgain: () => void; onCompare: () => void; onFixes: () => void }) {
  const { t } = useT();
  const last = m.attempts[m.attempts.length - 1];
  if (!last) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.wrap}>
          <Button label={t('Read the whole paragraph')} onPress={onAgain} />
        </View>
      </ScrollView>
    );
  }
  const all = last.verified.length === m.items.length;
  const left = m.items.filter((i) => !last.verified.includes(i.id));
  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.wrap}>
        {all ? (
          <Pop>
            <LinearGradient colors={[colors.violet1, colors.violet2]} style={styles.win}>
              <Ionicons name="trophy" size={42} color={colors.gold} />
              <T w="extrabold" size={24} color={colors.white} style={{ textAlign: 'center' }}>{t('You did it!')}</T>
              <T w="semibold" size={16} color={colors.white} style={{ textAlign: 'center' }}>{t('You mastered your entire paragraph.')}</T>
              <View style={styles.score}>
                <T w="extrabold" size={30} color={colors.white}>{ltr('100/100')}</T>
                <T w="semibold" size={13} color={colors.white}>{t('Paragraph Mastered')}</T>
              </View>
              <T size={12} color="rgba(255,255,255,0.85)" style={{ textAlign: 'center' }}>{t('Every correction was heard in one reading.')}</T>
            </LinearGradient>
          </Pop>
        ) : (
          <Card style={{ gap: 8 }}>
            <T w="bold" size={20}>{t('{n} of {total} corrections confirmed', { n: last.verified.length, total: m.items.length })}</T>
            <T size={14} color={colors.inkSoft}>{t('Almost there. These phrases still need the correction:')}</T>
            {left.map((it) => (
              <View key={it.id} style={styles.leftRow}>
                <Ionicons name={last.unsure.includes(it.id) ? 'help-circle' : 'close-circle'} size={18} color={last.unsure.includes(it.id) ? colors.goldInk : colors.grammar} />
                <View style={{ flex: 1 }}>
                  <T content size={14}>{it.quote} → <T content w="semibold" size={14} color={colors.good}>{it.fix}</T></T>
                  {last.unsure.includes(it.id) ? <T size={12} color={colors.inkSoft}>{t('Lango heard something close but could not be sure.')}</T> : null}
                </View>
              </View>
            ))}
            <Button label={t('Read it again')} icon="mic" onPress={onAgain} style={{ marginTop: 8 }} />
            <Button label={t('Practice the mistakes again')} variant="ghost" onPress={onFixes} />
          </Card>
        )}

        <Card style={{ marginTop: 14, gap: 10 }}>
          <T w="bold" size={16}>{t('Hear the difference')}</T>
          <T size={14} color={colors.inkSoft}>{t('Listen to your first recording and your new one, side by side.')}</T>
          <Button label={t('Compare the recordings')} variant="secondary" icon="swap-horizontal" onPress={onCompare} />
        </Card>
        {all ? <Button label={t('Repeat the challenge')} variant="ghost" icon="refresh" onPress={onAgain} style={{ marginTop: 10 }} /> : null}
        <T size={12} color={colors.inkFaint} style={{ marginTop: 14, textAlign: 'center' }}>
          {t('Saved with your session from {date}. It does not add a new session to your history.', { date: fmtDate(s.createdAt) })}
        </T>
      </View>
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ */
/* Hear the difference                                                  */
/* ------------------------------------------------------------------ */

function CompareView({ s, m, onAgain }: { s: Session; m: Mastery; onAgain: () => void }) {
  const { t } = useT();
  const mastered = m.masteredAt ? m.attempts.find((a) => a.at === m.masteredAt) : undefined;
  const after = mastered || m.attempts[m.attempts.length - 1];
  const [side, setSide] = useState<'before' | 'after'>('before');
  const beforePieces = useMemo(() => markMistakes(s.transcript, m.items), [s.transcript, m.items]);
  const afterPieces = useMemo(() => {
    if (!after) return [];
    return markText(
      after.text,
      m.items.flatMap((it) => {
        const c = changeOf(it.quote, it.fix);
        return c && after.verified.includes(it.id) ? [{ id: it.id, words: c.after, core: c.coreAfter }] : [];
      }),
    );
  }, [after, m.items]);

  if (!after) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.wrap}>
          <Card style={{ gap: 10 }}>
            <T size={15}>{t('Read the whole paragraph once to compare it with your first recording.')}</T>
            <Button label={t('Read the whole paragraph')} onPress={onAgain} />
          </Card>
        </View>
      </ScrollView>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.wrap}>
        <T w="bold" size={22}>{t('Hear the difference')}</T>
        <T size={14} color={colors.inkSoft} style={{ marginBottom: 12 }}>{t('Both are your full recordings, exactly as you said them.')}</T>
        <View style={styles.compareGrid}>
          <View style={styles.compareCol}>
            <FullPlayer id={`full-before-${s.id}`} audio={s.audio} title={t('BEFORE')} subtitle={t('Your first recording, {date}', { date: fmtDate(s.createdAt) })} color={colors.grammar} active={side === 'before'} onFocus={() => setSide('before')} />
          </View>
          <View style={styles.compareCol}>
            <FullPlayer id={`full-after-${after.at}`} audio={after.audio} title={t('AFTER')} subtitle={mastered ? t('Your mastered reading, {date}', { date: fmtDate(after.at) }) : t('Your latest reading, {date}', { date: fmtDate(after.at) })} color={colors.good} active={side === 'after'} onFocus={() => setSide('after')} />
          </View>
        </View>

        <View style={[styles.seg, { marginTop: 16 }]} accessibilityRole="tablist">
          {(['before', 'after'] as const).map((k) => (
            <Pressable key={k} onPress={() => setSide(k)} accessibilityRole="tab" accessibilityState={{ selected: side === k }} style={[styles.segBtn, side === k ? { backgroundColor: k === 'before' ? colors.grammar : colors.good } : null]}>
              <T w="semibold" size={13} color={side === k ? colors.white : colors.inkSoft}>{t(k === 'before' ? 'Original transcript' : 'New transcript')}</T>
            </Pressable>
          ))}
        </View>
        <Card style={{ marginTop: 10 }}>
          {side === 'before' ? (
            <Marked pieces={beforePieces} toneOf={() => 'mistake'} />
          ) : (
            <>
              <Marked pieces={afterPieces} toneOf={() => 'done'} />
              {after.stitched ? <T size={11} color={colors.inkFaint} style={{ marginTop: 8 }}>{t('Joined from the live checks, because the full recording was too long to send in one piece.')}</T> : null}
            </>
          )}
        </Card>
        <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>
          {side === 'before' ? t('Red: the mistakes you practiced.') : t('Green: corrections Lango heard in this reading.')}
        </T>
        <Button label={t('Repeat the challenge')} variant="ghost" icon="refresh" onPress={onAgain} style={{ marginTop: 14 }} />
      </View>
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ */

function Problem({ message, permission }: { message: string; permission?: boolean }) {
  const { t } = useT();
  return (
    <Card style={{ marginTop: 12, borderWidth: 1.5, borderColor: colors.grammarSoft }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="information-circle" size={22} color={colors.grammar} />
        <T size={14} style={{ flex: 1 }}>{t(message)}</T>
      </View>
      {permission && Platform.OS !== 'web' ? <Button label={t('Open settings')} variant="secondary" onPress={() => Linking.openSettings()} style={{ marginTop: 10 }} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48 },
  wrap: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  stepper: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingBottom: 8, maxWidth: 760, width: '100%', alignSelf: 'center' },
  step: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: colors.card, minHeight: 40 },
  stepNum: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, marginBottom: 4 },
  progressTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: colors.good },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 12, marginTop: 10 },
  fixClosed: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginTop: 12, minHeight: 52 },
  badge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', backgroundColor: colors.cardMuted, borderRadius: 999, padding: 4, gap: 4 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999, minHeight: 38, justifyContent: 'center' },
  practiceRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 4 },
  halo: { position: 'absolute', top: -8, left: -8, width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(236,45,94,0.16)' },
  micSmall: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  verdict: { borderRadius: radius.md, padding: 12 },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: colors.cardMuted },
  phrase: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: colors.grammarSoft, backgroundColor: colors.card, maxWidth: 320 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingTop: 12, paddingBottom: 18, backgroundColor: 'rgba(246,246,249,0.96)', borderTopWidth: 1, borderTopColor: colors.line },
  haloBig: { position: 'absolute', top: -10, left: -10, width: 104, height: 104, borderRadius: 52, backgroundColor: 'rgba(236,45,94,0.16)' },
  micBig: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', ...shadow },
  win: { borderRadius: radius.xl, padding: 22, alignItems: 'center', gap: 6 },
  score: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 22, marginVertical: 8 },
  leftRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 4 },
  compareGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  compareCol: { flexGrow: 1, flexBasis: 260 },
});
