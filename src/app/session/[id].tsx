import { useEffect, useRef, useState } from 'react';
import { dirIcon, isRTL, langInText, sidePadding, startBorder, startSpace, tr } from '@/lib/i18n';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bar, Button, Card, Header, IconBadge, Screen, ScoreRing, SectionTitle, T, fmtDate, fmtTime, tap } from '@/components/ui';
import { useStore } from '@/lib/store';
import { AfterSession } from '@/components/NextChallenge';
import { planNext } from '@/lib/coachPlan';
import { spokenHistory } from '@/lib/progress';
import { ListenButton, VoiceToggle, useVoiceSetting } from '@/components/Voice';
import { speak, stopSpeaking, useVoiceReady } from '@/lib/voice';
import { fillerSpans, mistakeTotal } from '@/lib/analysis';
import { asTarget, targetName, varietyLabel } from '@/lib/target';
import { shareText, shareUrl } from '@/lib/share';
import { reportFeedback } from '@/lib/api';
import { RatingPrompt, useRatingPrompt } from '@/components/RatingPrompt';
import { Loading } from '@/components/Loading';
import { arFonts, colors, CONTEXTS, fonts, radius } from '@/lib/theme';
import type { Session } from '@/lib/types';
import { useT } from '@/lib/useT';
import { LearningLoopCard } from '@/components/LearningLoop';
import { MasteryCard, canMaster } from '@/components/MasteryCard';

const FILLER_RE = /(\b(?:um+|uh+|erm|hmm+|mhm|basically|literally)\b|\blike,|, like\b|\byou know,|\bI mean,)/gi;

export default function SessionScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const { sessions, ready } = useStore();
  const { t } = useT();
  const s = sessions.find((x) => x.id === id);
  // Once the learner has finished a few sessions, ask once for a star rating, after the score lands.
  const rating = useRatingPrompt(fresh && s ? s.id : null);

  const voice = useVoiceSetting();
  const target = asTarget(s?.target);
  // English plays at once. Other languages wait until we know a voice is there.
  const voiceReady = useVoiceReady(target);
  const canSpeak = voice.on && voiceReady;
  const improved = s?.analysis?.improved || '';
  // Read the better version aloud once when fresh results open, if the voice coach is on.
  useEffect(() => {
    if (fresh && voice.on && improved && target === 'en') speak(`improved-${id}`, improved);
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Other languages are read aloud once we know their voice works.
  const spokeLate = useRef(false);
  useEffect(() => {
    if (fresh && target !== 'en' && voiceReady && voice.on && improved && !spokeLate.current) {
      spokeLate.current = true;
      speak(`improved-${id}`, improved, target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceReady]);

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
        <ResultHero
          score={a.overall}
          level={a.level ? t('Level {level}', { level: a.level }) : ''}
          title={t(a.overall >= 8.5 ? 'Excellent work' : a.overall >= 7 ? 'Nice job' : a.overall >= 5.5 ? 'Good progress' : 'Great start')}
          meta={`${target === 'ar' ? `${t(varietyLabel(s.variety))} · ` : target !== 'en' ? `${t(targetName(target))} · ` : ''}${ctx ? t(ctx.label) : ''} · ${t('{n} words', { n: s.wordCount })}${s.durationSec ? ` · ${fmtTime(s.durationSec)}` : ''}`}
          date={fmtDate(s.createdAt)}
        />

        {a.summary ? <T size={15} color={colors.inkSoft} style={{ marginTop: 16, lineHeight: 23 }}>{a.summary}</T> : null}
        {a.engine === 'offline' ? (
          <View style={styles.note}>
            <Ionicons name="cloud-offline-outline" size={16} color={colors.inkSoft} />
            <T size={12} color={colors.inkSoft} style={{ flex: 1 }}>{t('Quick on-device check. Connect to the internet for full AI coaching.')}</T>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
          <Count label={t('Fillers')} value={m.fillers} color={colors.filler} bg={colors.fillerSoft} />
          <Count label={t('Grammar')} value={m.grammar} color={colors.grammar} bg={colors.grammarSoft} />
          <Count label={t('Pronunciation')} value={m.pronunciation} color={colors.pron} bg={colors.pronSoft} />
        </View>

        {/* Grammar mistakes go to Paragraph Mastery; word choice and filler words keep the Learning Loop. */}
        <MasteryCard s={s} />
        {!canMaster(s) || s.retry ? <LearningLoopCard s={s} canSpeak={canSpeak} target={target} /> : null}

        <SectionTitle>{t('Score breakdown')}</SectionTitle>
        <Card>
          <Bar label={t('Grammar')} value={a.scores.grammar} color={colors.grammar} />
          <Bar label={t('Fluency')} value={a.scores.fluency} color={colors.filler} />
          <Bar label={t('Vocabulary')} value={a.scores.vocabulary} color={colors.vocab} />
          <Bar label={t('Clarity')} value={a.scores.clarity} color={colors.pron} />
        </Card>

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

        {a.grammar.length ? (
          <>
            <SectionTitle right={a.grammar.some((g) => g.quote && g.fix) ? <Pressable onPress={() => { tap(); router.push({ pathname: '/drill', params: { session: s.id } }); }} hitSlop={8} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{t('Practice them')}</T></Pressable> : undefined}>{t('Grammar fixes')}</SectionTitle>
            {a.grammar.map((g, i) => (
              <Card key={i} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <T w="semibold" size={15} color={colors.grammar} style={{ flex: 1 }}>{g.issue}</T>
                  {g.time != null ? <T size={12} color={colors.inkFaint}>{fmtTime(g.time)}</T> : null}
                </View>
                {g.quote ? <T size={14} color={colors.inkSoft} style={styles.strike} content>{g.quote}</T> : null}
                <View style={styles.fix}><Ionicons name="checkmark" size={16} color={colors.good} /><T w="medium" size={14} style={{ flex: 1 }} content>{g.fix}</T>{canSpeak ? <ListenButton id={`fix-${id}-${i}`} text={g.fix} target={target} label={t('Hear the fix')} compact /> : null}</View>
                {g.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 6 }}>{g.explanation}</T> : null}
              </Card>
            ))}
          </>
        ) : null}

        {a.fillers.length ? (
          <>
            <SectionTitle>{t('Filler words')}</SectionTitle>
            <Card>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {a.fillers.map((f) => (
                  <View key={f.word} style={[styles.fillerChip, sidePadding(12, 6)]}>
                    <T w="semibold" size={14} color={colors.filler}>{f.word}</T>
                    <View style={styles.fillerCount}><T w="bold" size={12} color={colors.filler}>{f.count}x</T></View>
                  </View>
                ))}
              </View>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 12 }}>{t('Tip: when you feel a filler coming, close your mouth and pause for half a second. Pauses sound confident.')}</T>
            </Card>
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

        {a.vocabulary.length ? (
          <>
            <SectionTitle>{t('Better word choices')}</SectionTitle>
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

        {s.source === 'voice' ? (
          // Spoken practice: progress since last time, then the next challenge (newest session only), with the coach's tip inside it.
          <AfterSession s={s} plan={spokenHistory(sessions, target)[0]?.id === s.id ? planNext(sessions, target) : null} tip={a.nextStep} canSpeak={canSpeak} />
        ) : a.nextStep ? (
          <Card style={{ marginTop: 16, backgroundColor: colors.brandSoft }}>
            <T w="bold" size={13} color={colors.brand}>{t('YOUR NEXT DRILL')}</T>
            <T w="medium" size={15} style={{ marginTop: 4 }}>{a.nextStep}</T>
          </Card>
        ) : null}

        <SectionTitle>{t('Transcript')}</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <View style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: colors.violet1 }} />
            <T w="semibold" size={14} color={colors.violet1}>{t(s.source === 'voice' || s.source === 'talk' ? 'You said' : s.source === 'sample' ? 'Sample' : 'You wrote')}</T>
          </View>
          <Transcript s={s} />
        </Card>

        <Button label={t(s.source === 'talk' ? 'Talk again' : 'Practice again')} icon={s.source === 'talk' ? 'chatbubbles' : 'mic'} onPress={() => router.replace(s.source === 'talk' ? '/talk' : '/practice')} style={{ marginTop: 24 }} />
        <Button label={t('Share my score')} icon="share-social" variant="secondary" onPress={share} style={{ marginTop: 10 }} />
        <ReportLink s={s} />
      </ScrollView>
      <RatingPrompt visible={rating.visible} onClose={rating.close} />
    </Screen>
  );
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

function Count({ label, value, color, bg }: { label: string; value: number; color: string; bg: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: bg, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 4, alignItems: 'center' }}>
      <T w="bold" size={24} color={color} style={{ lineHeight: 30 }}>{value}</T>
      <T w="medium" size={12} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
    </View>
  );
}

function Transcript({ s }: { s: Session }) {
  if (s.target === 'fr' || s.target === 'es' || s.target === 'de') {
    return (
      <Text style={[{ fontFamily: fonts.regular, fontSize: 15, lineHeight: 25, color: colors.ink }, isRTL() ? { textAlign: 'left', writingDirection: 'ltr' } : null]}>
        {fillerSpans(s.transcript, s.target).map((p, i) =>
          p.filler ? <Text key={i} style={{ backgroundColor: colors.fillerSoft, color: colors.filler, fontFamily: fonts.semibold }}>{p.text}</Text> : <Text key={i}>{p.text}</Text>,
        )}
      </Text>
    );
  }
  if (s.target === 'ar') {
    return (
      <Text style={{ fontFamily: arFonts.regular, fontSize: 16, lineHeight: 30, color: colors.ink, textAlign: 'right', writingDirection: 'rtl' }}>
        {fillerSpans(s.transcript, 'ar').map((p, i) =>
          p.filler ? <Text key={i} style={{ backgroundColor: colors.fillerSoft, color: colors.filler, fontFamily: arFonts.semibold }}>{p.text}</Text> : <Text key={i}>{p.text}</Text>,
        )}
      </Text>
    );
  }
  const parts = s.transcript.split(FILLER_RE);
  return (
    <Text style={[{ fontFamily: fonts.regular, fontSize: 15, lineHeight: 25, color: colors.ink }, isRTL() ? { textAlign: 'left', writingDirection: 'ltr' } : null]}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={{ backgroundColor: colors.fillerSoft, color: colors.filler, fontFamily: fonts.semibold }}>{p}</Text>
        ) : (
          <Text key={i}>{p}</Text>
        ),
      )}
    </Text>
  );
}

// Below these inner widths (card width minus padding) the text next to the ring gets too narrow to read, so the
// ring shrinks a little and then moves above the text. Measured from the card itself, because inside the desktop
// phone frame the window is far wider than the card.
const HERO_RING = 132;
const HERO_RING_SMALL = 112;
const HERO_GAP = 18;
const HERO_TEXT_MIN = 150;

/** The score card at the top of a result: ring, level badge, verdict and details. */
function ResultHero({ score, level, title, meta, date }: { score: number; level: string; title: string; meta: string; date: string }) {
  const [inner, setInner] = useState(0);
  const ring = inner >= HERO_RING + HERO_GAP + HERO_TEXT_MIN ? HERO_RING : HERO_RING_SMALL;
  const stacked = inner > 0 && inner < HERO_RING_SMALL + HERO_GAP + HERO_TEXT_MIN;
  const center = stacked ? ({ textAlign: 'center' } as const) : null;
  return (
    <LinearGradient
      colors={['#F0386A', '#B8327A', colors.violet2]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.hero, stacked && styles.heroStacked]}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width - 40);
        if (w !== inner) setInner(w);
      }}
    >
      <View style={{ opacity: inner ? 1 : 0, flexShrink: 0 }}>
        <ScoreRing score={score} size={stacked ? HERO_RING : ring} />
      </View>
      <View style={[styles.heroText, { opacity: inner ? 1 : 0 }, stacked ? styles.heroTextStacked : startSpace(HERO_GAP)]}>
        {level ? <View style={[styles.level, stacked && { alignSelf: 'center' }]}><T w="bold" size={13} color={colors.white} numberOfLines={1}>{level}</T></View> : null}
        <T w="bold" size={20} color={colors.white} style={[styles.heroTitle, center]}>{title}</T>
        <T size={13} color="rgba(255,255,255,0.88)" style={[styles.heroMeta, center]}>{meta}</T>
        <T size={12} color="rgba(255,255,255,0.75)" style={center}>{date}</T>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: 20, flexDirection: 'row', alignItems: 'center' },
  heroStacked: { flexDirection: 'column' },
  // minWidth 0 lets the column shrink inside the row, and normal word breaking keeps words whole.
  heroText: { flex: 1, minWidth: 0 },
  heroTextStacked: { flex: 0, alignSelf: 'stretch', alignItems: 'center', marginTop: 14 },
  heroTitle: { marginTop: 8, lineHeight: 26, wordBreak: 'normal', overflowWrap: 'normal' } as object,
  heroMeta: { marginTop: 4, wordBreak: 'normal', overflowWrap: 'break-word' } as object,
  level: { alignSelf: 'flex-start', flexShrink: 0, maxWidth: '100%', backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.cardMuted, padding: 10, borderRadius: 12, marginTop: 12 },
  strike: { marginTop: 8, textDecorationLine: 'line-through' },
  fix: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 6, backgroundColor: colors.goodSoft, borderRadius: 10, padding: 8 },
  fillerChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.fillerSoft, borderRadius: 12, height: 38 },
  fillerCount: { backgroundColor: '#FFE3BF', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
});
