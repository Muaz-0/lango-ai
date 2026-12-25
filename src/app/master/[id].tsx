// The correction journey for one session:
// 1. the paragraph as it was said, and one card that flips for each mistake, 2. read the whole paragraph back while
// it follows you (a part that stays red brings back only its own card),
// 3. compare the original and final recordings. A mastered paragraph is saved to the library.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, T, tap } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { CorrectionCard } from '@/components/CorrectionCard';
import { AudioButton } from '@/components/AudioButton';
import { MarkedText } from '@/components/MarkedTranscript';
import { markRuns } from '@/lib/words';
import { asTarget } from '@/lib/target';
import { ParagraphChallenge, type ChallengeResult } from '@/components/ParagraphChallenge';
import { Compare } from '@/components/Compare';
import { useCelebration } from '@/components/Celebration';
import { scoreOf } from '@/lib/score';
import { statusOf } from '@/lib/skills';
import { useStore } from '@/lib/store';
import { allVerified, canMaster, newMastery } from '@/lib/mastery';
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
  const { id, again, item } = useLocalSearchParams<{ id: string; again?: string; item?: string }>();
  const router = useRouter();
  const { sessions, mastery, saveMastery, learning } = useStore();
  const session = sessions.find((s) => s.id === id);
  const saved = mastery.find((m) => m.sessionId === id);
  // A paragraph in the library can be repeated even if its session was deleted from history.
  const source = session ?? (saved ? librarySession(saved) : undefined);
  // The mistake it was opened from, by its place in the session's list.
  const wanted = item != null ? source?.analysis.grammar[Number(item)]?.quote : undefined;
  const record = saved ?? (canMaster(source) ? newMastery(source) : null);
  const [last, setLast] = useState<ChallengeResult | null>(null);
  const [step, setStep] = useState<Step>(() => (saved?.status === 'mastered' && !again ? 'done' : saved && allVerified(saved) ? 'read' : 'fix'));
  const scroller = useRef<ScrollViewInstance>(null);
  // The card on top of the deck: the mistake this was opened from, else the first one not fixed yet.
  const [at, setAt] = useState(() => {
    const items = record?.items ?? [];
    const from = wanted ? items.findIndex((x) => x.quote === wanted) : -1;
    return Math.max(0, from >= 0 ? from : items.findIndex((x) => !x.verified));
  });
  // True while the card's mic is on or its take is being checked: nothing else on the screen may play or change the card then.
  const [cardBusy, setCardBusy] = useState(false);
  const runs = useMemo(() => (record ? markRuns(record.original, record.items.map((x) => ({ quote: x.quote })), [], []) : []), [record]);

  // Points and league, counted from what was really said right.
  const score = useMemo(() => scoreOf(learning, statusOf, source?.target || 'en'), [learning, source?.target]);
  const { celebrate, shake, overlay } = useCelebration(score.points);

  // Create the record the first time this session is opened here, so progress is kept.
  useEffect(() => {
    if (!saved && record) saveMastery(record.sessionId, () => record);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.id]);
  useEffect(() => () => stopClip(), []);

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
  const cur = Math.min(at, total - 1);
  const quiet = cardBusy ? { opacity: 0.45 } : null;
  // The next card that is not fixed yet, looking after this one first.
  const order = [...record.items.keys()].map((i) => (cur + 1 + i) % total);
  const nextOpen = order.find((i) => i !== cur && !record.items[i].verified) ?? -1;

  function onChallenge(r: ChallengeResult) {
    setLast(r);
    if (!r.allGreen) {
      // Keep the audio only when it is the take that masters the paragraph.
      dropRecording(r.audio);
      return;
    }
    // Each live green had its small cheer as it was said; finishing the whole paragraph gets the big one.
    celebrate(false, true);
    saveMastery(record!.sessionId, (m) => {
      const cur = m ?? record!;
      // The new final take replaces the old one only now that it passed too.
      if (cur.final?.audio && cur.final.audio !== r.audio) dropRecording(cur.final.audio);
      return {
        ...cur,
        status: 'mastered',
        completedAt: Date.now(),
        rounds: (cur.rounds || 0) + 1,
        final: { audio: r.audio, transcript: r.transcript, at: Date.now(), live: r.live },
      };
    });
    setStep('done');
    setTimeout(() => scroller.current?.scrollTo({ y: 0, animated: true }), 50);
  }

  return (
    <Screen>
      <Header title={tr('Master this session')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <Animated.View style={{ flex: 1, transform: [{ translateX: shake }] }}>
      <ScrollView ref={scroller} contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <View style={styles.points}>
          <Ionicons name="trophy" size={16} color={colors.gold} />
          <T w="bold" size={13}>{tr(score.league)} · {tr('{n} points', { n: score.points })}</T>
        </View>
        <Steps step={step} verified={verified} total={total} ready={ready} mastered={record.status === 'mastered'} onPick={(s) => { if (!cardBusy) setStep(s); }} />

        {step === 'fix' ? (
          <>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 14, lineHeight: 21 }}>
              {tr('Flip each card and say it the right way. Then you read the whole paragraph.')}
            </T>
            <View style={quiet} pointerEvents={cardBusy ? 'none' : 'auto'}>
            <Card style={{ marginTop: 14 }}>
              <T w="semibold" size={12} color={colors.inkSoft}>{tr('YOUR PARAGRAPH, AS YOU SAID IT')}</T>
              <View style={{ marginTop: 6 }}>
                <MarkedText runs={runs} target={asTarget(source.target)} picked={{ kind: 'grammar', ref: cur }} onPick={(_, ref) => { if (cardBusy) return; tap(); setAt(ref); }} />
              </View>
              {/* The learner's own recording, loaded only when this is pressed. */}
              {source.audio && source.source !== 'sample' ? <AudioButton id={`para-${record.sessionId}`} audio={source.audio} label={tr('Hear the whole recording')} tone="bad" style={{ marginTop: 10 }} /> : null}
              {total > 1 ? <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{tr('Tap a marked part to open its card.')}</T> : null}
            </Card>
            </View>
            <View style={styles.deck} accessible accessibilityLabel={tr('Card {i} of {n}', { i: cur + 1, n: total })}>
              <T w="bold" size={13} color={colors.brand}>{tr('Card {i} of {n}', { i: cur + 1, n: total })}</T>
              <T size={13} color={colors.inkSoft}>{tr('{n} of {total} fixed', { n: verified, total })}</T>
            </View>
            {/* Each part of the bar is a full-size button while there is room for one; with many cards the marked text is the way to jump. */}
            <View style={[styles.segs, quiet]} pointerEvents={cardBusy ? 'none' : 'auto'}>
              {record.items.map((x, i) => {
                const bar = <View style={[styles.seg, { backgroundColor: x.verified ? colors.good : i === cur ? colors.brand : colors.line }]} />;
                return total <= 6
                  ? <Pressable key={i} onPress={() => { tap(); setAt(i); }} style={styles.segTap} accessibilityRole="button" accessibilityLabel={tr('Card {i} of {n}', { i: i + 1, n: total })}>{bar}</Pressable>
                  : <View key={i} style={styles.segTap}>{bar}</View>;
              })}
            </View>
            <CorrectionCard key={cur} session={source} index={cur} onPass={() => celebrate()} onMic={setCardBusy} />
            {record.items[cur]?.verified && nextOpen >= 0 ? <Button label={tr('Next card')} icon="arrow-forward" disabled={cardBusy} onPress={() => { setAt(nextOpen); scroller.current?.scrollTo({ y: 0, animated: true }); }} /> : null}
            {!record.items[cur]?.verified && total > 1 ? <Button label={tr('Skip this card for now')} variant="ghost" disabled={cardBusy} onPress={() => setAt((cur + 1) % total)} /> : null}
            {ready ? (
              <>
              {record.status === 'mastered' ? null : <View style={styles.allDone}>
                <Ionicons name="trophy" size={20} color={colors.gold} />
                <T w="bold" size={14} style={{ flex: 1 }}>{total === 1 ? tr('Card fixed. Now say the whole paragraph.') : tr('All {n} cards fixed. Now say the whole paragraph.', { n: total })}</T>
              </View>}
              <Button label={tr('Next: read the whole paragraph')} icon="document-text" disabled={cardBusy} onPress={() => { tap(); setStep('read'); scroller.current?.scrollTo({ y: 0, animated: true }); }} style={{ marginTop: 8 }} />
              </>
            ) : (
              <View style={styles.locked}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.inkSoft} />
                <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{total === 1 ? tr('Fix this mistake to unlock the full paragraph challenge.') : tr('Fix all {n} mistakes to unlock the full paragraph challenge.', { n: total })}</T>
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
              <ParagraphChallenge session={source} mastery={record} onDone={onChallenge} onGreen={() => celebrate(true)} />
            </View>
            {last && !last.allGreen ? <TryAgain r={last} items={record.items} onCard={(i) => { setAt(i); setStep('fix'); scroller.current?.scrollTo({ y: 0, animated: true }); }} /> : null}
          </>
        ) : null}

        {step === 'done' && record.status === 'mastered' ? (
          <>
            <Trophy rounds={record.rounds || 1} />
            <Compare m={record} />
            <Saved sessionId={record.sessionId} />
            <Button label={tr('Back to Home')} icon="home" onPress={() => router.replace('/home')} style={{ marginTop: 14 }} />
            <Button label={tr('See it in my records')} icon="library" variant="secondary" onPress={() => router.push({ pathname: '/library/[id]', params: { id: record.sessionId } })} style={{ marginTop: 10 }} />
            <Button label={tr('Repeat the paragraph challenge')} icon="refresh" variant="ghost" onPress={() => { setLast(null); setStep('read'); }} style={{ marginTop: 4 }} />
          </>
        ) : null}
      </ScrollView>
      </Animated.View>
      {overlay}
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
    { key: 'done', label: tr('Hear the difference'), sub: mastered ? tr('Mastered') : '', enabled: mastered, done: mastered },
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

/**
 * Says the finished challenge was saved only after reading it back from the device's storage.
 * When that fails it says so and offers another try.
 */
function Saved({ sessionId }: { sessionId: string }) {
  const { saveMastery, verifySaved } = useStore();
  const [state, setState] = useState<'checking' | 'saved' | 'failed'>('checking');
  const check = () => verifySaved((d) => d.mastery.some((m) => m.sessionId === sessionId && m.status === 'mastered' && !!m.completedAt && !!m.final));
  useEffect(() => {
    let live = true;
    check().then((ok) => { if (live) setState(ok ? 'saved' : 'failed'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  if (state === 'checking') return null;
  if (state === 'failed') {
    return (
      <Card style={{ marginTop: 18, backgroundColor: colors.grammarSoft }}>
        <T w="semibold" size={15} color={colors.grammar}>{tr('We could not save this on your device.')}</T>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{tr('Your device may be out of storage. Free some space, then try again.')}</T>
        <Button
          label={tr('Try again')}
          icon="refresh"
          variant="secondary"
          onPress={() => {
            setState('checking');
            // Writes the same record again, then reads it back.
            saveMastery(sessionId, (m) => m ?? null);
            check().then((ok) => setState(ok ? 'saved' : 'failed'));
          }}
          style={{ marginTop: 10 }}
        />
      </Card>
    );
  }
  return (
    <Card style={{ marginTop: 18, backgroundColor: colors.goodSoft, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Ionicons name="checkmark-circle" size={24} color={colors.good} />
      <View style={{ flex: 1 }}>
        <T w="bold" size={16} color={colors.good}>{tr('Your completed practice has been saved!')}</T>
        <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{tr('Lango uses what you practiced here to choose your next exercises.')}</T>
      </View>
    </Card>
  );
}

function TryAgain({ r, items, onCard }: { r: ChallengeResult; items: { quote: string; fix: string }[]; onCard: (i: number) => void }) {
  const missed = r.green.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0 && items[i]);
  const whole = r.readShare >= 0.85;
  return (
    <Card style={{ marginTop: 16, backgroundColor: colors.fillerSoft }}>
      <T w="semibold" size={15}>
        {!whole ? tr('Read the whole paragraph, from start to finish.') : missed.length === 1 ? tr('So close. Only this card comes back.') : tr('So close. Only these {n} cards come back.', { n: missed.length })}
      </T>
      {r.transcript ? <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }} content>{tr('We heard: "{text}"', { text: r.transcript })}</T> : null}
      {/* Only the parts that stayed red go back to their cards; the parts said right are not practised again. */}
      {whole ? missed.map((i) => (
        <View key={i} style={styles.back}>
          <View>
            <T size={13} color={colors.grammar} style={{ textDecorationLine: 'line-through' }} content>{items[i].quote}</T>
            <T w="semibold" size={15} content>{items[i].fix}</T>
          </View>
          <Button label={tr('Practise this card')} variant="dark" onPress={() => onCard(i)} />
        </View>
      )) : null}
      {whole && missed.length ? <T size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>{tr('The other parts were right. After the card, read the paragraph once more.')}</T> : null}
    </Card>
  );
}

function Trophy({ rounds }: { rounds: number }) {
  const [pop] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: false }).start();
  }, [pop]);
  return (
    <Animated.View style={[styles.trophy, { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }], opacity: pop }]}>
      <View style={styles.trophyIcon}><Ionicons name="trophy" size={34} color={colors.gold} /></View>
      <T w="bold" size={20} style={{ marginTop: 10, textAlign: 'center' }}>{tr('Paragraph mastered!')}</T>
      <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 4 }}>
        {rounds > 1 ? tr('Mastered {n} times. Saved to your practice library.', { n: rounds }) : tr('Every fix said right, in one full read. Saved to your practice library.')}
      </T>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  allDone: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.goldSoft },
  deck: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 18 },
  segs: { flexDirection: 'row', gap: 5 },
  segTap: { flex: 1, height: 44, justifyContent: 'center' },
  seg: { height: 8, borderRadius: 4 },
  back: { gap: 10, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.white },
  points: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', backgroundColor: colors.goldSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, marginBottom: 12 },
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  stepOn: { borderColor: colors.brand },
  stepNum: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: colors.cardMuted, marginTop: 4 },
  trophy: { alignItems: 'center', marginTop: 18, padding: 20, borderRadius: radius.lg, backgroundColor: colors.goldSoft },
  trophyIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
