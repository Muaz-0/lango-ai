// The correction journey for one session:
// 1. fix each mistake with your own voice, 2. read the whole paragraph back while it follows you,
// 3. compare the original and final recordings. A mastered paragraph is saved to the library.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, tap } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { CorrectionCard } from '@/components/CorrectionCard';
import { ParagraphChallenge, type ChallengeResult } from '@/components/ParagraphChallenge';
import { Compare } from '@/components/Compare';
import { useStore } from '@/lib/store';
import { allVerified, canMaster, newMastery, selfMarkedCount } from '@/lib/mastery';
import { dropRecording } from '@/lib/audioStore';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { stopClip } from '@/lib/clips';

export default function MasterScreen() {
  const { ready } = useStore();
  return ready ? <MasterBody /> : <Loading />;
}

type Step = 'fix' | 'read' | 'done';

function MasterBody() {
  const { id, again } = useLocalSearchParams<{ id: string; again?: string }>();
  const router = useRouter();
  const { sessions, mastery, saveMastery } = useStore();
  const session = sessions.find((s) => s.id === id);
  const saved = mastery.find((m) => m.sessionId === id);
  // A paragraph in the library can be repeated even if its session was deleted from history.
  const source = session ?? (saved ? librarySession(saved) : undefined);
  const record = saved ?? (canMaster(source) ? newMastery(source) : null);
  const [last, setLast] = useState<ChallengeResult | null>(null);
  // The latest take that did not pass is kept until it is replaced or the screen closes, so the
  // learner can still save it if they decide to move on.
  const spare = useRef<string | null>(null);
  const [step, setStep] = useState<Step>(() => (saved?.status === 'mastered' && !again ? 'done' : saved && allVerified(saved) ? 'read' : 'fix'));
  const scroller = useRef<ScrollViewInstance>(null);

  // Create the record the first time this session is opened here, so progress is kept.
  useEffect(() => {
    if (!saved && record) saveMastery(record.sessionId, () => record);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.id]);
  useEffect(() => () => { stopClip(); if (spare.current) dropRecording(spare.current); }, []);

  const verified = useMemo(() => record?.items.filter((i) => i.verified).length ?? 0, [record]);

  if (!source || !record) {
    return (
      <Screen>
        <Header title={tr('Master this session')} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17} style={{ textAlign: 'center' }}>{tr('There are no grammar fixes to practice in this session.')}</T>
          <Button label={tr('Back to dashboard')} onPress={() => router.replace('/home')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  const ready = allVerified(record);
  const total = record.items.length;

  function onChallenge(r: ChallengeResult) {
    setLast(r);
    if (spare.current && spare.current !== r.audio) dropRecording(spare.current);
    spare.current = r.allGreen ? null : r.audio;
    if (!r.allGreen) return;
    tap('success');
    master(r, false);
  }

  /** Saves the take as the paragraph's final read. `own` marks a read the learner passed themselves. */
  function master(r: ChallengeResult, own: boolean) {
    spare.current = null;
    saveMastery(record!.sessionId, (m) => {
      const cur = m ?? record!;
      // The new final take replaces the old one only now that it passed too.
      if (cur.final?.audio && cur.final.audio !== r.audio) dropRecording(cur.final.audio);
      return {
        ...cur,
        status: 'mastered',
        completedAt: Date.now(),
        rounds: (cur.rounds || 0) + 1,
        final: { audio: r.audio, transcript: r.transcript, at: Date.now(), live: r.live, selfMarked: own },
      };
    });
    setStep('done');
    setTimeout(() => scroller.current?.scrollTo({ y: 0, animated: true }), 50);
  }

  return (
    <Screen>
      <Header title={tr('Master this session')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <ScrollView ref={scroller} contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Steps step={step} verified={verified} total={total} ready={ready} mastered={record.status === 'mastered'} onPick={(s) => setStep(s)} />

        {step === 'fix' ? (
          <>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 14, lineHeight: 21 }}>
              {tr('Hear how you said each one, then record the right version from memory. It turns green when we hear you say it right.')}
            </T>
            <SectionTitle>{tr('Your mistakes ({n} of {total} fixed)', { n: verified, total })}</SectionTitle>
            {record.items.map((_, i) => <CorrectionCard key={i} session={source} index={i} mode="practice" />)}
            {ready ? (
              <Button label={tr('Next: read the whole paragraph')} icon="document-text" onPress={() => { tap(); setStep('read'); scroller.current?.scrollTo({ y: 0, animated: true }); }} style={{ marginTop: 8 }} />
            ) : (
              <View style={styles.locked}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.inkSoft} />
                <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{tr('Fix all {n} mistakes to unlock the full paragraph challenge.', { n: total })}</T>
              </View>
            )}
          </>
        ) : null}

        {step === 'read' ? (
          <>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 14, lineHeight: 21 }}>
              {tr('Read your whole paragraph out loud, from the first word to the last. Say each red part the right way and watch it turn green.')}
            </T>
            <View style={{ marginTop: 16 }}>
              <ParagraphChallenge session={source} mastery={record} onDone={onChallenge} />
            </View>
            {last && !last.allGreen ? <TryAgain r={last} onSkip={() => { tap(); master(last, true); }} /> : null}
          </>
        ) : null}

        {step === 'done' && record.status === 'mastered' ? (
          <>
            <Trophy rounds={record.rounds || 1} own={!!record.final?.selfMarked} marked={selfMarkedCount(record)} />
            <Compare m={record} />
            <Button label={tr('Open my practice library')} icon="library" onPress={() => router.push('/library')} style={{ marginTop: 18 }} />
            <Button label={tr('Repeat the paragraph challenge')} icon="refresh" variant="secondary" onPress={() => { setLast(null); setStep('read'); }} style={{ marginTop: 10 }} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** A minimal session rebuilt from a library record, so a paragraph can be repeated after its session was deleted. */
function librarySession(m: import('@/lib/types').Mastery): import('@/lib/types').Session {
  return {
    id: m.sessionId,
    createdAt: m.createdAt,
    context: 'casual',
    source: m.originalAudio ? 'voice' : 'text',
    durationSec: null,
    transcript: m.original,
    segments: [],
    wordCount: 0,
    target: m.target,
    audio: m.originalAudio,
    analysis: {
      overall: 0, level: null, scores: { grammar: 0, vocabulary: 0, fluency: 0, clarity: 0 }, summary: '', fillers: [], vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', engine: 'offline',
      grammar: m.items.map((i) => ({ quote: i.quote, fix: i.fix, issue: i.issue, explanation: i.explanation, time: i.span?.start ?? null, span: i.span })),
    },
  };
}

function Steps({ step, verified, total, ready, mastered, onPick }: { step: Step; verified: number; total: number; ready: boolean; mastered: boolean; onPick: (s: Step) => void }) {
  const items: { key: Step; label: string; sub: string; enabled: boolean; done: boolean }[] = [
    { key: 'fix', label: tr('Fix each mistake'), sub: `${verified}/${total}`, enabled: true, done: ready },
    { key: 'read', label: tr('Read it all'), sub: ready ? tr('Unlocked') : tr('Locked'), enabled: ready, done: mastered },
    { key: 'done', label: tr('Compare'), sub: mastered ? tr('Mastered') : '', enabled: mastered, done: mastered },
  ];
  return (
    <View style={styles.steps}>
      {items.map((it, i) => {
        const on = step === it.key;
        return (
          <Pressable key={it.key} disabled={!it.enabled} onPress={() => { tap(); onPick(it.key); }} style={[styles.step, on && styles.stepOn, !it.enabled && { opacity: 0.5 }]} accessibilityRole="tab" accessibilityState={{ selected: on, disabled: !it.enabled }}>
            <View style={[styles.stepNum, { backgroundColor: it.done ? colors.good : on ? colors.brand : colors.line }]}>
              {it.done ? <Ionicons name="checkmark" size={13} color={colors.white} /> : <T w="bold" size={12} color={on ? colors.white : colors.inkSoft}>{i + 1}</T>}
            </View>
            <T w="semibold" size={12} color={on ? colors.ink : colors.inkSoft} style={{ textAlign: 'center' }}>{it.label}</T>
            {it.sub ? <T size={11} color={colors.inkFaint}>{it.sub}</T> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function TryAgain({ r, onSkip }: { r: ChallengeResult; onSkip: () => void }) {
  const left = r.green.filter((g) => !g).length;
  return (
    <Card style={{ marginTop: 16, backgroundColor: colors.grammarSoft }}>
      <T w="semibold" size={15} color={colors.grammar}>
        {r.readShare < 0.85 ? tr('Read the whole paragraph, from start to finish.') : tr('{n} still red. Read it again and say those parts the right way.', { n: left })}
      </T>
      {r.transcript ? <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }} content>{tr('We heard: "{text}"', { text: r.transcript })}</T> : null}
      {/* If the words were right and Lango missed them, the learner says so and moves on. */}
      <Pressable onPress={onSkip} style={styles.skip} accessibilityRole="button">
        <Ionicons name="arrow-forward-circle-outline" size={17} color={colors.inkSoft} />
        <T w="semibold" size={13} color={colors.inkSoft}>{tr('I read it right, finish this paragraph')}</T>
      </Pressable>
    </Card>
  );
}

function Trophy({ rounds, own, marked }: { rounds: number; own: boolean; marked: number }) {
  const [pop] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: false }).start();
  }, [pop]);
  return (
    <Animated.View style={[styles.trophy, { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }], opacity: pop }]}>
      <View style={styles.trophyIcon}><Ionicons name="trophy" size={34} color={colors.gold} /></View>
      <T w="bold" size={20} style={{ marginTop: 10, textAlign: 'center' }}>{tr('Paragraph mastered!')}</T>
      <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 4 }}>
        {own
          ? tr('You marked this read as done. Saved to your practice library.')
          : rounds > 1
            ? tr('Mastered {n} times. Saved to your practice library.', { n: rounds })
            : tr('Every fix said right, in one full read. Saved to your practice library.')}
      </T>
      {/* Say plainly which parts Lango heard and which the learner marked themselves. */}
      {marked > 0 && !own ? (
        <T size={12} color={colors.inkFaint} style={{ textAlign: 'center', marginTop: 6 }}>{tr('{n} of your fixes were marked by you rather than heard.', { n: marked })}</T>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  stepOn: { borderColor: colors.brand },
  stepNum: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: colors.cardMuted, marginTop: 4 },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 12 },
  trophy: { alignItems: 'center', marginTop: 18, padding: 20, borderRadius: radius.lg, backgroundColor: colors.goldSoft },
  trophyIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
