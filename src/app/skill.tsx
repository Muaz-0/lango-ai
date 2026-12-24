// Practice for one learning target, as a card: hear the original mistake in your own voice, flip the card to the
// right version and why, say it, compare before and after, then use it in new sentences until you feel confident.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, T, fmtDate } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { AudioButton } from '@/components/AudioButton';
import { ListenButton } from '@/components/Voice';
import { SentenceHelp } from '@/components/SentenceHelp';
import { StatusChip, heardText } from '@/components/SkillCard';
import { Exercise } from '@/components/Exercise';
import { MistakeCard } from '@/components/MistakeCard';
import { useCelebration } from '@/components/Celebration';
import { scoreOf } from '@/lib/score';
import { Achievement } from '@/components/Achievement';
import { useStore } from '@/lib/store';
import { beforeAfter, shownStatus, statusOf } from '@/lib/skills';
import { categoryName, clipFor, exampleClip, skillTitle, skillWords, statusLook, type Clip } from '@/lib/skillText';
import { ownEarlierRecording } from '@/lib/mastery';
import { stopClip } from '@/lib/clips';
import { stopSpeaking } from '@/lib/voice';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { Skill, SkillExample } from '@/lib/types';

export default function SkillScreen() {
  const { ready } = useStore();
  return ready ? <Body /> : <Loading />;
}

function Body() {
  // `of`: how many cards the training plan session started with.
  const { id, queue, of } = useLocalSearchParams<{ id: string; queue?: string; of?: string }>();
  const router = useRouter();
  const { learning } = useStore();
  const skill = learning.skills.find((s) => s.id === id);
  const [confident, setConfident] = useState<number | null>(null);
  const [finished, setFinished] = useState<{ right: number; wrong: number } | null>(null);
  const [now] = useState(() => Date.now());
  // One mic at a time: the card's or the exercise's under it.
  const [mic, setMic] = useState<'card' | 'exercise' | null>(null);
  const cardMic = useCallback((on: boolean) => setMic((m) => (on ? 'card' : m === 'card' ? null : m)), []);
  const exerciseMic = useCallback((on: boolean) => setMic((m) => (on ? 'exercise' : m === 'exercise' ? null : m)), []);
  useEffect(() => () => { stopClip(); stopSpeaking(); }, []);
  const points = useMemo(() => scoreOf(learning, statusOf, skill?.target).points, [learning, skill?.target]);
  const { celebrate, shake, overlay } = useCelebration(points);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/learn'));
  if (!skill) {
    return (
      <Screen>
        <Header title={tr('Practice')} onBack={back} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17} style={{ textAlign: 'center' }}>{tr('This practice target is no longer here.')}</T>
          <Button label={tr('Back to Practice')} onPress={() => router.replace('/learn')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  const rest = (queue || '').split('|').filter(Boolean);
  const queueNext = rest.length ? () => router.replace({ pathname: '/skill', params: { id: rest[0], ...(rest.length > 1 ? { queue: rest.slice(1).join('|') } : null), ...(of ? { of } : null) } }) : undefined;
  const total = Number(of) || 0;
  const card = total - rest.length;
  const example = skill.examples.find((e) => e.fix) ?? skill.examples[0];

  return (
    <Screen>
      <Header title={tr('Practice')} onBack={back} />
      <Animated.View style={{ flex: 1, transform: [{ translateX: shake }] }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {total > 1 && card >= 1 ? (
            <View style={styles.cards} accessible accessibilityLabel={tr('Card {i} of {n}', { i: card, n: total })}>
              <T w="bold" size={13} color={colors.brand}>{tr('Card {i} of {n}', { i: card, n: total })}</T>
              <View style={styles.cardsBar}><View style={[styles.cardsFill, { width: `${(card / total) * 100}%` }]} /></View>
            </View>
          ) : null}
          {/* A mistake with a fix is practised as a card that flips. A filler has no sentence to say back, so it keeps the plain card. */}
          {example?.fix && skill.category !== 'filler'
            ? <MistakeCard key={skill.id} skill={skill} example={example} now={now} queueNext={queueNext} onRight={() => celebrate()} micLocked={mic === 'exercise'} onMic={cardMic} />
            : <TargetCard skill={skill} example={example} now={now} />}
          {finished ? (
            <Finished skill={skill} tally={finished} onMore={() => setFinished(null)} />
          ) : skill.category === 'filler' ? (
            <Card style={{ marginTop: 16 }}>
              <T w="bold" size={17}>{tr('Practice it by speaking')}</T>
              <T size={14} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 21 }}>
                {tr('A filler goes away with speaking practice, not translation. Record a new take and pause silently where you would say "{word}".', { word: skill.before })}
              </T>
              {/* In a plan the card stays underneath, so the learner can come back to the next one. */}
              <Button label={tr('Record now')} icon="mic" onPress={() => router[queueNext && of ? 'push' : 'replace']({ pathname: '/practice', params: { focus: skill.id } })} style={{ marginTop: 14 }} />
              {queueNext ? <Button label={tr('Next mistake')} icon="arrow-forward" variant="secondary" onPress={queueNext} style={{ marginTop: 8 }} /> : null}
            </Card>
          ) : (
            <Exercise
              skill={skill}
              example={example}
              queueNext={queueNext}
              onRight={() => celebrate()}
              onConfident={(right) => setConfident(right)}
              onFinish={(tally) => setFinished(tally)}
              onOther={() => router.replace('/learn')}
              micLocked={mic === 'card'}
              onMic={exerciseMic}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      </Animated.View>
      {overlay}
      {confident !== null ? (
        // After the celebration: in a training plan, the next card. Otherwise the normal Record screen, with this
        // target as a gentle reminder; the mic stays off until tapped.
        <Achievement skill={skill} right={confident} onDone={() => { setConfident(null); if (queueNext && of) queueNext(); else router.replace({ pathname: '/practice', params: { focus: skill.id } }); }} />
      ) : null}
    </Screen>
  );
}

const CLIP_LABEL: Record<Clip['exact'], string> = { words: 'Hear your mistake', sentence: 'Hear the sentence', full: 'Hear the full recording' };

/** The target itself: what went wrong, the learner's own recording of it, and how it should sound. */
function TargetCard({ skill, example, now }: { skill: Skill; example: SkillExample | undefined; now: number }) {
  const { sessions, mastery, keepWhy } = useStore();
  const from = example ? sessions.find((s) => s.id === example.sessionId) : undefined;
  const clip = exampleClip(sessions, example);
  // The improved version: the learner's own later recording when there is one, otherwise a voice that is clearly labelled as AI.
  const later = beforeAfter(skill).after;
  const laterSession = later?.via === 'recording' ? sessions.find((s) => s.id === later.sessionId) : undefined;
  const ownClip: Clip | null = later?.audio
    ? { audio: later.audio, exact: 'full' }
    : laterSession ? clipFor(laterSession, later?.span, skill.after) : null;
  const earlier = !ownClip && example?.fix ? ownEarlierRecording(mastery, example.fix) : null;
  const own = ownClip ?? (earlier ? { audio: earlier, exact: 'full' as const } : null);

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T w="semibold" size={12} color={colors.inkFaint} style={{ flex: 1 }}>{categoryName(skill.category)}</T>
        <StatusChip skill={skill} now={now} />
      </View>
      <T w="bold" size={24} style={{ marginTop: 4, lineHeight: 32 }} content>{skillTitle(skill)}</T>
      <T size={13} color={colors.inkSoft}>{heardText(skill)}{example ? ` · ${fmtDate(example.at)}` : ''}</T>

      {example && example.fix ? (
        <SentenceHelp
          open="why"
          fixed
          onClose={() => {}}
          target={skill.target}
          quote={example.quote}
          fix={example.fix}
          showFix
          explanation={example.why}
          explainedIn={from?.explainedIn}
          why={skill.why}
          category={skill.category}
          onSave={(x) => { if (x.why) keepWhy(skill.id, x.why); }}
        />
      ) : null}

      <View style={styles.pair}>
        <View style={styles.side}>
          <T w="semibold" size={11} color={colors.grammar}>{tr('BEFORE')}</T>
          <AudioButton
            id={`sk-before-${skill.id}`}
            audio={clip?.audio}
            start={clip?.start}
            end={clip?.end}
            label={tr(clip ? CLIP_LABEL[clip.exact] : 'Hear your mistake')}
            tone="bad"
            missing={from?.source === 'text' ? tr('You typed this one, so there is no recording of it.') : tr('The recording of this one is not on this device.')}
          />
          {clip && clip.exact !== 'words' ? <T size={11} color={colors.inkFaint}>{tr('The exact moment could not be found, so this plays more of the recording.')}</T> : null}
        </View>
        {skill.category !== 'filler' && example?.fix ? (
          <View style={styles.side}>
            <T w="semibold" size={11} color={colors.good}>{tr('AFTER')}</T>
            {own ? (
              <>
                <AudioButton id={`sk-after-${skill.id}`} audio={own.audio} start={own.start} end={own.end} label={tr('Hear yourself say it right')} tone="good" />
                <T size={11} color={colors.inkFaint}>{tr('Your own voice, from a later recording.')}</T>
              </>
            ) : (
              <>
                <ListenButton id={`sk-ai-${skill.id}`} text={example.fix} target={skill.target} label={tr('Hear it said right')} />
                <T size={11} color={colors.inkFaint}>{tr('AI voice, not yours. Your own recording appears here once you say it right.')}</T>
              </>
            )}
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** "Finish for now": what was saved, with no pressure to do more. */
function Finished({ skill, tally, onMore }: { skill: Skill; tally: { right: number; wrong: number }; onMore: () => void }) {
  const router = useRouter();
  const { verifySaved } = useStore();
  const [saved, setSaved] = useState<boolean | null>(null);
  const answers = tally.right + tally.wrong;
  useEffect(() => {
    let live = true;
    // Nothing answered means nothing new to save.
    verifySaved((d) => answers === 0 || d.learning.skills.some((s) => s.id === skill.id && s.attempts.length > 0)).then((ok) => { if (live) setSaved(ok); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [now] = useState(() => Date.now());
  const look = statusLook(shownStatus(skill, now));
  return (
    <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
      <Ionicons name={saved === false ? 'alert-circle' : 'checkmark-circle'} size={40} color={saved === false ? colors.grammar : colors.good} />
      <T w="bold" size={19} style={{ marginTop: 8, textAlign: 'center' }}>{saved === false ? tr('We could not save this on your device.') : tr('Good work. Your progress is saved.')}</T>
      {answers > 0 ? (
        <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>
          {tr('{right} right, {wrong} to try again', { right: tally.right, wrong: tally.wrong })}
        </T>
      ) : null}
      <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>
        {tr('"{target}" stays in your practice as: {status}. Come back whenever you like.', { target: skillWords(skill), status: look.text })}
      </T>
      <Button label={tr('Back to Practice')} icon="barbell" onPress={() => router.replace('/learn')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
      <Button label={tr('Back to Home')} icon="home" variant="secondary" onPress={() => router.replace('/home')} style={{ marginTop: 10, alignSelf: 'stretch' }} />
      <Button label={tr('Practice more')} variant="ghost" onPress={onMore} style={{ marginTop: 4, alignSelf: 'stretch' }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 6, marginBottom: 12 },
  cardsBar: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  cardsFill: { height: 8, borderRadius: 4, backgroundColor: colors.brand },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  side: { flexGrow: 1, flexBasis: 200, gap: 6, borderRadius: radius.md },
});
