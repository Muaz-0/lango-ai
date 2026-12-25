// The end of a practice: the cards the learner said out loud today, each with how they said it before and how
// they say it now, in their own voice. Everything here comes from tries that are stored; when there are none
// the page says so. No recording is loaded until a play button is pressed, and nothing is sent anywhere.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, T } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { AudioButton } from '@/components/AudioButton';
import { Diff } from '@/components/SentenceHelp';
import { useStore } from '@/lib/store';
import { todayCards } from '@/lib/skills';
import { diffRange, exampleClip } from '@/lib/skillText';
import { playClip, stopClip, useClip } from '@/lib/clips';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export default function Today() {
  const { ready } = useStore();
  return ready ? <Body /> : <Loading />;
}

const afterId = (id: string) => `td-after-${id}`;

function Body() {
  const router = useRouter();
  const { learning, sessions } = useStore();
  const [now] = useState(() => Date.now());
  const cards = useMemo(() => todayCards(learning.skills, now), [learning.skills, now]);
  const fixed = cards.filter((c) => c.fixed).length;
  const first = cards.filter((c) => c.firstTry).length;
  // The learner's own right recordings, in the order they were practised.
  const mine = useMemo(() => cards.filter((c) => c.after?.audio).map((c) => ({ id: afterId(c.key), audio: c.after!.audio! })), [cards]);
  // Where each card's first recording is, worked out once and not on every change of the player.
  const rows = useMemo(() => cards.map((c) => ({ c, clip: exampleClip(sessions, c.before), d: c.quote ? diffRange(c.quote, c.fix) : null })), [cards, sessions]);
  const clipNow = useClip();
  // "Play all": the place in the list, moved on only when the clip before it has really finished.
  const run = useRef<{ at: number; armed: boolean } | null>(null);
  const [running, setRunning] = useState(false);

  // Leaving the page, to another screen on top of it too, ends "play all" and whatever is playing.
  useFocusEffect(useCallback(() => () => { run.current = null; setRunning(false); stopClip(); }, []));
  useEffect(() => {
    const r = run.current;
    if (!r) return;
    const id = mine[r.at]?.id;
    if (clipNow.playing === id || clipNow.loading === id) { r.armed = true; return; }
    if (!r.armed) return;
    const next = clipNow.finished === id ? mine[r.at + 1] : null;
    if (!next) { run.current = null; setRunning(false); return; }
    run.current = { at: r.at + 1, armed: false };
    playClip(next.id, next.audio, undefined, undefined, { restart: true }).then((ok) => { if (!ok) { run.current = null; setRunning(false); } });
  }, [clipNow, mine]);

  const playAll = () => {
    if (running) { run.current = null; setRunning(false); stopClip(); return; }
    if (!mine.length) return;
    run.current = { at: 0, armed: false };
    setRunning(true);
    playClip(mine[0].id, mine[0].audio, undefined, undefined, { restart: true }).then((ok) => { if (!ok) { run.current = null; setRunning(false); } });
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/learn'));

  if (!cards.length) {
    return (
      <Screen>
        <Header title={tr("Today's practice")} onBack={back} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17} style={{ textAlign: 'center' }}>{tr('You have not practised a card today yet.')}</T>
          <Button label={tr('Practice')} onPress={() => router.replace('/learn')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title={tr("Today's practice")} onBack={back} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <T w="bold" size={24} style={{ lineHeight: 32 }}>{tr('Listen to how far you came today')}</T>
        <View style={styles.facts}>
          <Fact value={cards.length} label={tr('Cards today')} color={colors.brand} />
          <Fact value={fixed} label={tr('Said right')} color={colors.good} />
          <Fact value={first} label={tr('Right on the first try')} color={colors.vocab} />
        </View>
        {mine.length >= 2 ? (
          <Button label={tr(running ? 'Stop' : 'Play all my fixes in a row')} icon={running ? 'stop' : 'play'} onPress={playAll} style={{ marginTop: 16 }} />
        ) : null}
        <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{tr('Every recording here is your own voice.')}</T>

        {rows.map(({ c, clip, d }) => {
          return (
            <Card key={c.key} style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T w="semibold" size={12} color={c.fixed ? colors.good : colors.inkSoft} style={{ flex: 1 }}>
                  {tr(!c.fixed ? 'Not there yet' : c.firstTry ? 'Right on the first try' : 'Right after {n} tries', { n: c.tries })}
                </T>
                {c.fixed ? <Ionicons name="checkmark-circle" size={18} color={colors.good} /> : null}
              </View>
              {c.quote ? (
                <View style={[styles.side, { backgroundColor: colors.grammarSoft }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="bold" size={11} color={colors.grammar}>{tr('BEFORE')}</T>
                    <Diff text={c.quote} range={d?.before ?? null} />
                    {clip ? null : <T size={12} color={colors.inkSoft} style={{ marginTop: 4 }}>{tr('The recording of this one is not on this device.')}</T>}
                  </View>
                  <AudioButton compact id={`td-before-${c.key}`} audio={clip?.audio} start={clip?.start} end={clip?.end} label={tr('Hear yourself say it')} tone="bad" />
                </View>
              ) : null}
              {c.fixed ? (
                <View style={[styles.side, { backgroundColor: colors.goodSoft }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="bold" size={11} color={colors.good}>{tr('AFTER')}</T>
                    <Diff text={c.fix} range={d?.after ?? null} good />
                  </View>
                  <AudioButton compact id={afterId(c.key)} audio={c.after?.audio} label={tr('Hear your correct version')} tone="good" />
                </View>
              ) : (
                <Button label={tr('Try this card again')} variant="secondary" onPress={() => router.push({ pathname: '/skill', params: { id: c.skill.id } })} style={{ marginTop: 10 }} />
              )}
            </Card>
          );
        })}

        <T size={12} color={colors.inkSoft} style={{ marginTop: 16, lineHeight: 18 }}>
          {tr('Saying a sentence back is a first step. It only counts as mastered after you use it right in new sentences, on different days.')}
        </T>
        <Button label={tr('Done')} onPress={() => router.replace('/learn')} style={{ marginTop: 16 }} />
      </ScrollView>
    </Screen>
  );
}

function Fact({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={styles.fact}>
      <T w="bold" size={22} color={color}>{value}</T>
      <T size={12} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', gap: 8, marginTop: 14 },
  fact: { flex: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: colors.white },
  side: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, padding: 12, borderRadius: radius.md },
});
