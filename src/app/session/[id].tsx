import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bar, Button, Card, Header, IconBadge, Screen, ScoreRing, SectionTitle, T, fmtDate, fmtTime, tap } from '@/components/ui';
import { useStore } from '@/lib/store';
import { ListenButton, VoiceToggle, useVoiceSetting } from '@/components/Voice';
import { speak, stopSpeaking } from '@/lib/voice';
import { mistakeTotal } from '@/lib/analysis';
import { shareText, shareUrl } from '@/lib/share';
import { reportFeedback } from '@/lib/api';
import { colors, CONTEXTS, fonts, radius } from '@/lib/theme';
import type { Session } from '@/lib/types';

const FILLER_RE = /(\b(?:um+|uh+|erm|hmm+|mhm|basically|literally)\b|\blike,|, like\b|\byou know,|\bI mean,)/gi;

export default function SessionScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const { sessions } = useStore();
  const s = sessions.find((x) => x.id === id);

  const voice = useVoiceSetting();
  const improved = s?.analysis?.improved || '';
  // Read the better version aloud once when fresh results open, if the voice coach is on.
  useEffect(() => {
    if (fresh && voice.on && improved) speak(`improved-${id}`, improved);
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (fresh && s) tap('success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!s) {
    return (
      <Screen>
        <Header title="Analysis" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17}>This session is no longer here</T>
          <Button label="Back to dashboard" onPress={() => router.replace('/home')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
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
        `I scored ${a.overall.toFixed(1)}/10 on my English speaking practice with Lango AI${a.level ? ` (level ${a.level})` : ''}. ${m.fillers} filler words and ${m.grammar} grammar fixes to work on.${url ? ` Try it: ${url}` : ''}`,
    );
  };

  return (
    <Screen>
      <Header
        title="Your Analysis"
        onBack={() => (fresh ? router.replace('/home') : router.canGoBack() ? router.back() : router.replace('/home'))}
        right={<Pressable onPress={share} hitSlop={10} accessibilityLabel="Share result"><Ionicons name="share-outline" size={23} color={colors.ink} /></Pressable>}
      />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={['#F0386A', '#B8327A', colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <ScoreRing score={a.overall} />
          <View style={{ flex: 1, marginLeft: 18 }}>
            {a.level ? (
              <View style={styles.level}><T w="bold" size={13} color={colors.white}>Level {a.level}</T></View>
            ) : null}
            <T w="bold" size={20} color={colors.white} style={{ marginTop: 8, lineHeight: 26 }}>
              {a.overall >= 8.5 ? 'Excellent work' : a.overall >= 7 ? 'Nice job' : a.overall >= 5.5 ? 'Good progress' : 'Great start'}
            </T>
            <T size={13} color="rgba(255,255,255,0.88)" style={{ marginTop: 4 }}>
              {ctx?.label} · {s.wordCount} words{s.durationSec ? ` · ${fmtTime(s.durationSec)}` : ''}
            </T>
            <T size={12} color="rgba(255,255,255,0.75)">{fmtDate(s.createdAt)}</T>
          </View>
        </LinearGradient>

        {a.summary ? <T size={15} color={colors.inkSoft} style={{ marginTop: 16, lineHeight: 23 }}>{a.summary}</T> : null}
        {a.engine === 'offline' ? (
          <View style={styles.note}>
            <Ionicons name="cloud-offline-outline" size={16} color={colors.inkSoft} />
            <T size={12} color={colors.inkSoft} style={{ flex: 1 }}>Quick on-device check. Connect to the internet for full AI coaching.</T>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
          <Count label="Fillers" value={m.fillers} color={colors.filler} bg={colors.fillerSoft} />
          <Count label="Grammar" value={m.grammar} color={colors.grammar} bg={colors.grammarSoft} />
          <Count label="Pronunciation" value={m.pronunciation} color={colors.pron} bg={colors.pronSoft} />
        </View>

        <SectionTitle>Score breakdown</SectionTitle>
        <Card>
          <Bar label="Grammar" value={a.scores.grammar} color={colors.grammar} />
          <Bar label="Fluency" value={a.scores.fluency} color={colors.filler} />
          <Bar label="Vocabulary" value={a.scores.vocabulary} color={colors.vocab} />
          <Bar label="Clarity" value={a.scores.clarity} color={colors.pron} />
        </Card>

        {a.improved ? (
          <>
            <SectionTitle right={<VoiceToggle />}>Say it better</SectionTitle>
            <Card style={{ borderLeftWidth: 4, borderLeftColor: colors.good }}>
              <T size={15} style={{ lineHeight: 24 }}>{a.improved}</T>
              {voice.on ? <ListenButton id={`improved-${id}`} text={a.improved} label="Hear it said naturally" /> : null}
            </Card>
          </>
        ) : null}

        {a.grammar.length ? (
          <>
            <SectionTitle>Grammar fixes</SectionTitle>
            {a.grammar.map((g, i) => (
              <Card key={i} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <T w="semibold" size={15} color={colors.grammar} style={{ flex: 1 }}>{g.issue}</T>
                  {g.time != null ? <T size={12} color={colors.inkFaint}>{fmtTime(g.time)}</T> : null}
                </View>
                {g.quote ? <T size={14} color={colors.inkSoft} style={styles.strike}>{g.quote}</T> : null}
                <View style={styles.fix}><Ionicons name="checkmark" size={16} color={colors.good} /><T w="medium" size={14} style={{ flex: 1 }}>{g.fix}</T>{voice.on ? <ListenButton id={`fix-${id}-${i}`} text={g.fix} label="Hear the fix" compact /> : null}</View>
                {g.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 6 }}>{g.explanation}</T> : null}
              </Card>
            ))}
          </>
        ) : null}

        {a.fillers.length ? (
          <>
            <SectionTitle>Filler words</SectionTitle>
            <Card>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {a.fillers.map((f) => (
                  <View key={f.word} style={styles.fillerChip}>
                    <T w="semibold" size={14} color={colors.filler}>{f.word}</T>
                    <View style={styles.fillerCount}><T w="bold" size={12} color={colors.filler}>{f.count}x</T></View>
                  </View>
                ))}
              </View>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 12 }}>Tip: when you feel a filler coming, close your mouth and pause for half a second. Pauses sound confident.</T>
            </Card>
          </>
        ) : null}

        {a.pronunciation.length ? (
          <>
            <SectionTitle>Pronunciation</SectionTitle>
            {a.pronunciation.map((p, i) => (
              <Card key={i} style={{ marginBottom: 10, flexDirection: 'row', gap: 12 }}>
                <IconBadge icon="mic" color={colors.pron} bg={colors.pronSoft} size={40} />
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={15} color={colors.pron}>{p.word}</T>
                  <T size={14} color={colors.inkSoft}>{p.tip}</T>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {a.vocabulary.length ? (
          <>
            <SectionTitle>Better word choices</SectionTitle>
            {a.vocabulary.map((v, i) => (
              <Card key={i} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <T w="medium" size={14} color={colors.inkSoft}>{`"${v.quote}"`}</T>
                  <Ionicons name="arrow-forward" size={14} color={colors.inkFaint} />
                  <T w="semibold" size={14} color={colors.vocab}>{v.better}</T>
                </View>
                {v.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 4 }}>{v.explanation}</T> : null}
              </Card>
            ))}
          </>
        ) : null}

        {a.strengths.length ? (
          <>
            <SectionTitle>What you did well</SectionTitle>
            <Card>
              {a.strengths.map((t, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 10, marginBottom: i < a.strengths.length - 1 ? 10 : 0 }}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.good} />
                  <T size={14} style={{ flex: 1 }}>{t}</T>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        {a.nextStep ? (
          <Card style={{ marginTop: 16, backgroundColor: colors.brandSoft }}>
            <T w="bold" size={13} color={colors.brand}>YOUR NEXT DRILL</T>
            <T w="medium" size={15} style={{ marginTop: 4 }}>{a.nextStep}</T>
          </Card>
        ) : null}

        <SectionTitle>Transcript</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <View style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: colors.violet1 }} />
            <T w="semibold" size={14} color={colors.violet1}>{s.source === 'voice' ? 'You said' : s.source === 'sample' ? 'Sample' : 'You wrote'}</T>
          </View>
          <Transcript s={s} />
        </Card>

        <Button label="Practice again" icon="mic" onPress={() => router.replace('/practice')} style={{ marginTop: 24 }} />
        <Button label="Share my score" icon="share-social" variant="secondary" onPress={share} style={{ marginTop: 10 }} />
        <ReportLink s={s} />
      </ScrollView>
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
      if (typeof window !== 'undefined' && window.confirm('Report this feedback?\n\nTell us the coach got something wrong or said something inappropriate. We use reports to improve Lango.')) send('wrong');
      return;
    }
    Alert.alert('Report this feedback', 'What is the problem?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'It is wrong', onPress: () => send('wrong') },
      { text: 'It is inappropriate', onPress: () => send('offensive') },
    ]);
  };
  return (
    <Pressable onPress={done ? undefined : ask} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 18, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }}>
      <Ionicons name={done ? 'checkmark-circle' : 'flag-outline'} size={15} color={colors.inkFaint} />
      <T size={13} color={colors.inkFaint}>{done ? 'Thanks, we will look at this' : 'Report this feedback'}</T>
    </Pressable>
  );
}

function Count({ label, value, color, bg }: { label: string; value: number; color: string; bg: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: bg, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' }}>
      <T w="bold" size={24} color={color} style={{ lineHeight: 30 }}>{value}</T>
      <T w="medium" size={12} color={colors.inkSoft} numberOfLines={1}>{label}</T>
    </View>
  );
}

function Transcript({ s }: { s: Session }) {
  const parts = s.transcript.split(FILLER_RE);
  return (
    <Text style={{ fontFamily: fonts.regular, fontSize: 15, lineHeight: 25, color: colors.ink }}>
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

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: 20, flexDirection: 'row', alignItems: 'center' },
  level: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.cardMuted, padding: 10, borderRadius: 12, marginTop: 12 },
  strike: { marginTop: 8, textDecorationLine: 'line-through' },
  fix: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 6, backgroundColor: colors.goodSoft, borderRadius: 10, padding: 8 },
  fillerChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.fillerSoft, borderRadius: 12, paddingLeft: 12, paddingRight: 6, height: 38 },
  fillerCount: { backgroundColor: '#FFE3BF', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
});
