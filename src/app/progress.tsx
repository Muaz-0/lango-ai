// One learning target over time: how the learner sounded when they made the mistake, how they
// sound now, and every attempt in between. Recordings are the learner's own and are loaded only
// when played. When there is no later recording, the page says so instead of playing anything else.
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtDate } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { AudioButton } from '@/components/AudioButton';
import { Diff } from '@/components/SentenceHelp';
import { StatusChip, heardText } from '@/components/SkillCard';
import { useStore } from '@/lib/store';
import { beforeAfter, normWords } from '@/lib/skills';
import { categoryName, clipFor, diffRange, exampleClip, sentenceWith, skillTitle, statusLook } from '@/lib/skillText';
import { stopClip } from '@/lib/clips';
import { colors, CONTEXTS, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { Session, Skill, SkillAttempt } from '@/lib/types';

const VIA: Record<SkillAttempt['via'], string> = { voice: 'Practice, spoken', text: 'Practice, typed', repeat: 'Fix said back', recording: 'Normal recording' };

export default function Progress() {
  const { ready } = useStore();
  return ready ? <Body /> : <Loading />;
}

function Body() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { learning, sessions } = useStore();
  const [now] = useState(() => Date.now());
  const skill = learning.skills.find((s) => s.id === id);
  useEffect(() => () => stopClip(), []);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/records'));
  if (!skill) {
    return (
      <Screen>
        <Header title={tr('Your progress')} onBack={back} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17} style={{ textAlign: 'center' }}>{tr('This practice target is no longer here.')}</T>
          <Button label={tr('Learning records')} onPress={() => router.replace('/records')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  const { before, after } = beforeAfter(skill);
  const evidence = statusLook(skill.status);
  const practice = () => router.push({ pathname: '/skill', params: { id: skill.id } });

  return (
    <Screen>
      <Header title={tr('Your progress')} onBack={back} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T w="semibold" size={12} color={colors.inkFaint} style={{ flex: 1 }}>{categoryName(skill.category)}</T>
            <StatusChip skill={skill} now={now} />
          </View>
          <T w="bold" size={24} style={{ marginTop: 4, lineHeight: 32 }} content>{skillTitle(skill)}</T>
          <T size={13} color={colors.inkSoft}>{heardText(skill)}</T>
          <View style={styles.facts}>
            <Fact value={skill.right} label={tr('Right in practice')} color={colors.good} />
            <Fact value={skill.wrong} label={tr('To try again')} color={colors.grammar} />
            <Fact value={skill.usedRight} label={tr('Right in recordings')} color={colors.vocab} />
          </View>
          {/* Two separate signals: what the evidence shows, and how the learner feels. */}
          <T size={13} color={colors.inkSoft} style={{ marginTop: 12 }}>{tr('What your answers show so far: {status}', { status: evidence.text })}</T>
          {skill.confidentAt ? <T size={13} color={colors.inkSoft}>{tr('You said you feel confident on {date}.', { date: fmtDate(skill.confidentAt) })}</T> : null}
          {skill.status !== 'mastered' ? <T size={12} color={colors.inkFaint} style={{ marginTop: 6 }}>{tr('Mastered means: right in several different sentences, on different days, and in a normal recording.')}</T> : null}
        </Card>

        <SectionTitle>{tr('Before and after, in your own voice')}</SectionTitle>
        <View style={styles.pair}>
          <Card style={[styles.half, { borderTopColor: colors.grammar }]}>
            <T w="bold" size={12} color={colors.grammar}>{tr('BEFORE')}</T>
            {before ? <BeforeSide skill={skill} sessions={sessions} /> : <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }}>{tr('No recording yet')}</T>}
          </Card>
          <Card style={[styles.half, { borderTopColor: colors.good }]}>
            <T w="bold" size={12} color={colors.good}>{tr('AFTER')}</T>
            {after ? <AfterSide skill={skill} attempt={after} sessions={sessions} /> : (
              <>
                <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }}>{tr('There is no later recording of you saying this right yet. Say it right once and your own recording appears here.')}</T>
                {skill.category !== 'filler' ? <Button label={tr('Record a new answer')} icon="mic" variant="secondary" onPress={practice} style={{ marginTop: 12 }} /> : null}
              </>
            )}
          </Card>
        </View>

        {skill.examples.length ? (
          <>
            <SectionTitle>{tr('Every time you made this mistake')}</SectionTitle>
            {skill.examples.map((e, i) => {
              const clip = exampleClip(sessions, e);
              const d = e.fix ? diffRange(e.quote, e.fix) : null;
              return (
                <Card key={`${e.sessionId}-${i}`} style={{ marginBottom: 10 }}>
                  <T size={12} color={colors.inkFaint}>{fmtDate(e.at)}{contextOf(sessions, e.sessionId)}</T>
                  <View style={styles.line}><Ionicons name="close-circle" size={16} color={colors.grammar} style={{ marginTop: 3 }} /><Diff text={e.quote} range={d?.before ?? null} /></View>
                  {e.fix ? <View style={styles.line}><Ionicons name="checkmark-circle" size={16} color={colors.good} style={{ marginTop: 3 }} /><Diff text={e.fix} range={d?.after ?? null} good /></View> : null}
                  <AudioButton id={`ex-${skill.id}-${i}`} audio={clip?.audio} start={clip?.start} end={clip?.end} label={tr(clip?.exact === 'words' ? 'Hear your mistake' : clip?.exact === 'sentence' ? 'Hear the sentence' : 'Hear the full recording')} tone="bad" missing={tr('The recording of this one is not on this device.')} style={{ marginTop: 10 }} />
                </Card>
              );
            })}
          </>
        ) : null}

        {skill.attempts.length ? (
          <>
            <SectionTitle>{tr('Every attempt since')}</SectionTitle>
            {skill.attempts.map((a) => <AttemptRow key={a.id} skill={skill} a={a} sessions={sessions} />)}
          </>
        ) : null}

        {skill.category !== 'filler' ? <Button label={tr('Practice this now')} icon="barbell" onPress={practice} style={{ marginTop: 18 }} /> : null}
      </ScrollView>
    </Screen>
  );
}

const contextOf = (sessions: Session[], id: string) => {
  const s = sessions.find((x) => x.id === id);
  const c = s ? CONTEXTS.find((k) => k.key === s.context) : null;
  return c ? ` · ${tr(c.label)}` : '';
};

function BeforeSide({ skill, sessions }: { skill: Skill; sessions: Session[] }) {
  const e = beforeAfter(skill).before!;
  const clip = exampleClip(sessions, e);
  const d = e.fix ? diffRange(e.quote, e.fix) : null;
  return (
    <>
      <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{fmtDate(e.at)}{contextOf(sessions, e.sessionId)}</T>
      <AudioButton id={`pb-${skill.id}`} audio={clip?.audio} start={clip?.start} end={clip?.end} label={tr(clip?.exact === 'sentence' ? 'Hear the sentence' : clip?.exact === 'full' ? 'Hear the full recording' : 'Hear your mistake')} tone="bad" missing={tr('The recording of this one is not on this device.')} />
      <View style={[styles.line, { marginTop: 10 }]}><Diff text={e.quote} range={d?.before ?? null} /></View>
    </>
  );
}

/** Marks the right words inside a later sentence. */
function afterRange(text: string, phrase: string): [number, number] | null {
  const want = normWords(phrase);
  const tokens = String(text || '').split(/\s+/).filter(Boolean).map((w) => normWords(w)[0] || '');
  if (!want.length) return null;
  for (let i = 0; i + want.length <= tokens.length; i++) {
    if (want.every((w, k) => tokens[i + k] === w)) return [i, i + want.length];
  }
  return null;
}

function AfterSide({ skill, attempt, sessions }: { skill: Skill; attempt: SkillAttempt; sessions: Session[] }) {
  const from = attempt.via === 'recording' ? sessions.find((s) => s.id === attempt.sessionId) : undefined;
  const clip = attempt.audio ? { audio: attempt.audio, start: undefined, end: undefined } : from ? clipFor(from, attempt.span, skill.after) : null;
  const text = attempt.answer || (from ? sentenceWith(from.transcript, skill.after) : '');
  return (
    <>
      <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{fmtDate(attempt.at)} · {tr(VIA[attempt.via])}</T>
      <AudioButton id={`pa-${skill.id}`} audio={clip?.audio} start={clip?.start} end={clip?.end} label={tr('Hear yourself say it right')} tone="good" missing={tr('The recording of this one is not on this device.')} />
      {text ? <View style={[styles.line, { marginTop: 10 }]}><Diff text={text} range={afterRange(text, skill.after)} good /></View> : null}
    </>
  );
}

function AttemptRow({ skill, a, sessions }: { skill: Skill; a: SkillAttempt; sessions: Session[] }) {
  const from = a.via === 'recording' ? sessions.find((s) => s.id === a.sessionId) : undefined;
  const clip = a.audio ? { audio: a.audio, start: undefined, end: undefined } : from ? clipFor(from, a.span, skill.after) : null;
  const text = a.answer || (from ? sentenceWith(from.transcript, skill.after) : '');
  return (
    <Card style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={a.ok ? 'checkmark-circle' : 'close-circle'} size={18} color={a.ok ? colors.good : colors.grammar} />
        <T w="semibold" size={13} style={{ flex: 1 }}>{tr(VIA[a.via])}</T>
        <T size={12} color={colors.inkFaint}>{fmtDate(a.at)}</T>
      </View>
      {a.prompt ? <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }} content>{a.prompt}</T> : null}
      {text ? <T size={14} style={{ marginTop: 4 }} content>{text}</T> : a.via === 'recording' ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{tr('This mistake did not come back in that recording.')}</T> : null}
      {a.via !== 'text' && (clip || a.via !== 'recording') ? (
        <AudioButton id={`at-${a.id}`} audio={clip?.audio} start={clip?.start} end={clip?.end} label={tr('Play')} tone={a.ok ? 'good' : 'bad'} missing={tr('The recording of this one is not on this device.')} style={{ marginTop: 8 }} />
      ) : null}
    </Card>
  );
}

function Fact({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
      <T w="bold" size={20} color={color}>{value}</T>
      <T size={11} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexGrow: 1, flexBasis: 260, borderTopWidth: 4, borderRadius: radius.lg },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
});
