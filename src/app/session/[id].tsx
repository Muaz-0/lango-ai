import { useEffect, useMemo, useState } from 'react';
import { dirIcon, langInText, startBorder, tr } from '@/lib/i18n';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MarkedTranscript } from '@/components/MarkedTranscript';
import { VoiceNoteLine } from '@/components/VoiceNoteLine';
import { Button, Card, Header, IconBadge, Screen, SectionTitle, T, fmtDate, fmtTime, tap } from '@/components/ui';
import { useStore } from '@/lib/store';
import { ListenButton, VoiceToggle, useVoiceSetting } from '@/components/Voice';
import { stopSpeaking, useVoiceReady } from '@/lib/voice';
import { scoreLabel, wasSpoken } from '@/lib/scoreLabel';
import { mistakeTotal } from '@/lib/analysis';
import { asTarget, targetName, varietyLabel } from '@/lib/target';
import { shareText, shareUrl } from '@/lib/share';
import { reportFeedback } from '@/lib/api';
import { RatingPrompt, useRatingPrompt } from '@/components/RatingPrompt';
import { MistakeSlides } from '@/components/MistakeSlides';
import { Rings } from '@/components/PerformanceRings';
import { ScoreHero } from '@/components/ScoreHero';
import { Suggestions } from '@/components/Suggestions';
import { LearningLoopCard } from '@/components/LearningLoop';
import { ProgressSince } from '@/components/ProgressSince';
import { canMaster, fixesOf } from '@/lib/mastery';
import { stopClip } from '@/lib/clips';
import { Loading } from '@/components/Loading';
import { AiRetry } from '@/components/AiRetry';
import { colors, CONTEXTS } from '@/lib/theme';
import type { Session } from '@/lib/types';
import { SessionDelete } from '@/components/SessionDelete';
import { useT } from '@/lib/useT';

export default function SessionScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const { sessions, ready } = useStore();
  const { t } = useT();
  const s = sessions.find((x) => x.id === id);
  // Once the learner has finished a few sessions, ask once for a star rating, after the score lands.
  const rating = useRatingPrompt(fresh && s ? s.id : null);
  useEffect(() => () => stopClip(), []);

  const voice = useVoiceSetting();
  const target = asTarget(s?.target);
  // English plays at once. Other languages wait until we know a voice is there.
  const voiceReady = useVoiceReady(target);
  const canSpeak = voice.on && voiceReady;
  const spoken = wasSpoken(s?.source || '');
  // Nothing is read aloud by itself: the better version plays only when its listen button is tapped,
  // so opening results never starts a network request for a voice.
  useEffect(() => () => stopSpeaking(), [id]);

  useEffect(() => {
    if (fresh && s) tap('success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!s && !ready) return <Loading />;
  if (!s) {
    return (
      <Screen>
        <Header title={t('Analysis')} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17}>{t('This session is no longer here')}</T>
          <Button label={t('Back to dashboard')} onPress={() => router.replace('/home')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  const a = s.analysis;
  const m = mistakeTotal(a);
  const ctx = CONTEXTS.find((c) => c.key === s.context);

  const share = async () => {
    const url = shareUrl();
    await shareText(
      t('I scored {score}/10 on my {language} speaking practice with Lango AI{level}. {f} filler words and {g} grammar fixes to work on.{url}', {
        language: langInText(targetName(target)),
        score: a.overall.toFixed(1),
        level: a.level ? t(' (level {level})', { level: a.level }) : '',
        f: m.fillers,
        g: m.grammar,
        url: url ? t(' Try it: {url}', { url }) : '',
      }),
    );
  };

  return (
    <Screen>
      <Header
        title={t('Your Analysis')}
        onBack={() => (fresh ? router.replace('/home') : router.canGoBack() ? router.back() : router.replace('/home'))}
        right={<Pressable onPress={share} hitSlop={10} accessibilityLabel={t('Share result')}><Ionicons name="share-outline" size={23} color={colors.ink} /></Pressable>}
      />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <ScoreHero
          score={a.overall}
          level={a.level}
          label={t(scoreLabel(a.overall))}
          chips={[
            ...(ctx ? [{ icon: 'chatbubbles-outline' as const, text: `${target === 'ar' ? `${t(varietyLabel(s.variety))} · ` : target !== 'en' ? `${t(targetName(target))} · ` : ''}${t(ctx.label)}` }] : []),
            { icon: 'text-outline' as const, text: t('{n} words', { n: s.wordCount }) },
            ...(s.durationSec ? [{ icon: 'time-outline' as const, text: fmtTime(s.durationSec) }] : []),
          ]}
          date={fmtDate(s.createdAt)}
        />

        {a.summary ? (
          <Card style={styles.summary}>
            <IconBadge icon="sparkles" color={colors.brand} bg={colors.brandSoft} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={14} accessibilityRole="header">{t('How you did')}</T>
              <T size={14} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 21 }}>{a.summary}</T>
            </View>
          </Card>
        ) : null}
        {a.engine === 'offline' ? <AiRetry session={s} /> : null}

        <SectionTitle>{t('Score breakdown')}</SectionTitle>
        <Rings
          rings={[
            { key: 'grammar', title: 'Grammar', color: colors.grammar, value: a.scores.grammar, change: null },
            ...(spoken ? [{ key: 'fluency', title: 'Fluency', color: colors.filler, value: a.scores.fluency, change: null }] : []),
            { key: 'vocabulary', title: 'Vocabulary', color: colors.vocab, value: a.scores.vocabulary, change: null },
            { key: 'clarity', title: 'Clarity', color: colors.pron, value: a.scores.clarity, change: null },
          ]}
        >
          {spoken ? (
            <View style={styles.fillers}>
              <Ionicons name="chatbubble-ellipses" size={18} color={colors.filler} />
              <T w="extrabold" size={20} style={{ lineHeight: 26 }}>{m.fillers}</T>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={13}>{t('Filler words')}</T>
                <T size={12} color={colors.inkSoft} numberOfLines={2} content>{a.fillers.length ? a.fillers.map((f) => `${f.word} ×${f.count}`).join('   ') : t('None this time. Clean speaking!')}</T>
              </View>
            </View>
          ) : null}
        </Rings>

        {s.voiceId ? <VoiceNoteLine note={s.voiceId} /> : null}
        <MarkedTranscript key={s.id} s={s} target={target} canSpeak={canSpeak} />

        {a.grammar.length ? (
          <>
            <SectionTitle right={a.grammar.some((g) => g.quote && g.fix) ? <Pressable onPress={() => { tap(); router.push({ pathname: '/drill', params: { session: s.id } }); }} hitSlop={8} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{t('Practice them')}</T></Pressable> : undefined}>{t('My mistakes')}</SectionTitle>
            <Mistakes key={s.id} s={s} target={target} canSpeak={canSpeak} />
            {canMaster(s) ? <MasterCta session={s} /> : null}
          </>
        ) : null}

        {a.improved ? (
          <>
            <SectionTitle right={voiceReady ? <VoiceToggle /> : undefined}>{t('Say it better')}</SectionTitle>
            <Card style={startBorder(4, colors.good)}>
              <T size={15} style={{ lineHeight: 24 }} content>{a.improved}</T>
              {a.romanized ? (
                <>
                  <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 12 }}>{t('HOW TO SAY IT')}</T>
                  <T size={14} color={colors.inkSoft} content>{a.romanized}</T>
                </>
              ) : null}
              {a.meaning ? (
                <>
                  <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{t('MEANING')}</T>
                  <T size={14} color={colors.inkSoft}>{a.meaning}</T>
                </>
              ) : null}
              {canSpeak ? <ListenButton id={`improved-${id}`} text={a.improved} target={target} label={t('Hear it said naturally')} /> : null}
            </Card>
          </>
        ) : null}

        {a.rephrase?.length ? (
          <>
            <SectionTitle>{t('More ways to say it')}</SectionTitle>
            <T size={13} color={colors.inkSoft} style={{ marginBottom: 10 }}>{t('Your own sentences, said other ways. Swipe to compare.')}</T>
            <Suggestions list={a.rephrase} target={target} canSpeak={canSpeak} idBase={`re-${id}`} />
          </>
        ) : null}

        {a.vocabulary.length ? (
          <>
            <SectionTitle>{t('Better word choices')}</SectionTitle>
            <T size={13} color={colors.inkSoft} style={{ marginBottom: 10 }}>{t('Not mistakes: these words would sound more natural or precise.')}</T>
            {a.vocabulary.map((v, i) => (
              <Card key={i} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <T w="medium" size={14} color={colors.inkSoft}>{`"${v.quote}"`}</T>
                  <Ionicons name={dirIcon('arrow-forward')} size={14} color={colors.inkFaint} />
                  <T w="semibold" size={14} color={colors.vocab}>{v.better}</T>
                </View>
                {v.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 4 }}>{v.explanation}</T> : null}
              </Card>
            ))}
          </>
        ) : null}

        {a.pronunciation.length ? (
          <>
            <SectionTitle>{t('Pronunciation')}</SectionTitle>
            {a.pronunciation.map((p, i) => (
              <Card key={i} style={{ marginBottom: 10, flexDirection: 'row', gap: 12 }}>
                <IconBadge icon="mic" color={colors.pron} bg={colors.pronSoft} size={40} />
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={15} color={colors.pron} content>{p.word}</T>
                  <T size={14} color={colors.inkSoft}>{p.tip}</T>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {/* Learning Loop: a second try at one better word or the most used filler. Grammar has "Master this session" above. */}
        <LearningLoopCard s={s} canSpeak={canSpeak} target={target} />

        {a.strengths.length ? (
          <>
            <SectionTitle>{t('What you did well')}</SectionTitle>
            <Card>
              {a.strengths.map((st, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 10, marginBottom: i < a.strengths.length - 1 ? 10 : 0 }}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.good} />
                  <T size={14} style={{ flex: 1 }}>{st}</T>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        <ProgressSince s={s} />

        {a.nextStep ? (
          <Card style={{ marginTop: 16, backgroundColor: colors.brandSoft }}>
            <T w="bold" size={13} color={colors.brand}>{t('YOUR NEXT DRILL')}</T>
            <T w="medium" size={15} style={{ marginTop: 4 }}>{a.nextStep}</T>
          </Card>
        ) : null}
        <DrillChoice s={s} />

        <Button label={t(s.source === 'talk' ? 'Talk again' : 'Practice again')} icon={s.source === 'talk' ? 'chatbubbles' : 'mic'} onPress={() => router.replace(s.source === 'talk' ? '/talk' : '/practice')} style={{ marginTop: 24 }} />
        <Button label={t('Share my score')} icon="share-social" variant="secondary" onPress={share} style={{ marginTop: 10 }} />
        <ReportLink s={s} />
        <SessionDelete s={s} />
      </ScrollView>
      <RatingPrompt visible={rating.visible} onClose={rating.close} />
    </Screen>
  );
}

/**
 * Practice the corrections of this session now, or leave them for later. Later needs no new record: they were
 * put in the learning profile when the session was saved, and the Practice tab brings them back for review.
 * Shown only when there is something to practise.
 */
function DrillChoice({ s }: { s: Session }) {
  const router = useRouter();
  const { t } = useT();
  const [later, setLater] = useState(false);
  // A sample session is not put in the learning profile, so nothing would be kept for later.
  if (s.source === 'sample' || !fixesOf(s).length) return null;
  const id = s.id;
  const whole = canMaster(s);
  const now = () => router.push(whole ? { pathname: '/master/[id]', params: { id } } : { pathname: '/drill', params: { session: id } });
  if (later) {
    return (
      <View accessibilityLiveRegion="polite" style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="bookmark" size={18} color={colors.brand} />
        <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('These corrections are kept with your mistakes in Practice. You can practise them there any time.')}</T>
        <Pressable onPress={() => router.push('/learn')} accessibilityRole="link" hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T w="semibold" size={13} color={colors.brand}>{t('Open Practice')}</T>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
      <Button label={t('Practice now')} icon="flash" onPress={now} style={{ flex: 1 }} />
      <Button label={t('Practice later')} icon="bookmark-outline" variant="secondary" onPress={() => setLater(true)} style={{ flex: 1 }} />
    </View>
  );
}

/** The mistakes as cards that turn, with the ones already said right marked. */
function Mistakes({ s, target, canSpeak }: { s: Session; target: ReturnType<typeof asTarget>; canSpeak: boolean }) {
  const router = useRouter();
  const { mastery } = useStore();
  const m = mastery.find((x) => x.sessionId === s.id);
  const fixed = useMemo(() => new Set(m?.items.filter((i) => i.verified).map((i) => i.quote) ?? []), [m]);
  const sessionId = s.id;
  const whole = canMaster(s);
  // It opens on the mistake of the card that was tapped.
  const practise = (i: number) => router.push(whole ? { pathname: '/master/[id]', params: { id: sessionId, item: String(i) } } : { pathname: '/drill', params: { session: sessionId, start: String(i) } });
  return <MistakeSlides s={s} target={target} canSpeak={canSpeak} fixed={fixed} onPractice={practise} />;
}

/** Lets people flag feedback that looks wrong or inappropriate. Only the AI's output is sent. */
function ReportLink({ s }: { s: Session }) {
  const [done, setDone] = useState(false);
  const send = (reason: 'wrong' | 'offensive') => {
    const a = s.analysis;
    const feedback = JSON.stringify({ overall: a.overall, improved: a.improved, grammar: a.grammar.slice(0, 5).map((g) => g.fix), nextStep: a.nextStep });
    setDone(true);
    reportFeedback(reason, feedback).catch(() => {});
  };
  const ask = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${tr('Report this feedback?')}\n\n${tr('Tell us the coach got something wrong or said something inappropriate. We use reports to improve Lango.')}`)) send('wrong');
      return;
    }
    Alert.alert(tr('Report this feedback'), tr('What is the problem?'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('It is wrong'), onPress: () => send('wrong') },
      { text: tr('It is inappropriate'), onPress: () => send('offensive') },
    ]);
  };
  return (
    <Pressable onPress={done ? undefined : ask} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 18, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }}>
      <Ionicons name={done ? 'checkmark-circle' : 'flag-outline'} size={15} color={colors.inkFaint} />
      <T size={13} color={colors.inkFaint}>{tr(done ? 'Thanks, we will look at this' : 'Report this feedback')}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: { marginTop: 12, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  fillers: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.fillerSoft, borderRadius: 14, padding: 12 },
});

/** Invites the learner into the full correction journey for this session. */
function MasterCta({ session }: { session: import('@/lib/types').Session }) {
  const router = useRouter();
  const { mastery } = useStore();
  const m = mastery.find((x) => x.sessionId === session.id);
  const n = fixesOf(session).length;
  const done = m?.items.filter((i) => i.verified).length ?? 0;
  const mastered = m?.status === 'mastered';
  return (
    <Pressable onPress={() => { tap(); router.push({ pathname: '/master/[id]', params: { id: session.id } }); }} style={({ pressed }) => [masterStyles.cta, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
      <View style={[masterStyles.grad, { backgroundColor: mastered ? colors.good : colors.brand }]}>
        <Ionicons name={mastered ? 'trophy' : 'ribbon-outline'} size={26} color={colors.white} />
        <View style={{ flex: 1 }}>
          <T w="bold" size={16} color={colors.white}>{tr(mastered ? 'Paragraph mastered' : 'Master this session')}</T>
          <T size={13} color="rgba(255,255,255,0.9)">
            {mastered ? tr('Compare your recordings or repeat the challenge.') : m ? tr('{n} of {total} fixes done. Keep going.', { n: done, total: n }) : tr('Fix each mistake with your voice, then read the whole paragraph back.')}
          </T>
        </View>
        <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.white} />
      </View>
    </Pressable>
  );
}

const masterStyles = StyleSheet.create({
  cta: { marginTop: 4, marginBottom: 6, borderRadius: 18, overflow: 'hidden' },
  grad: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
});
