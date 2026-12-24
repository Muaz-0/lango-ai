// The report after a rehearsal (a call or a text one): how it went, a few real numbers, the mistakes that
// were corrected during the talk, and tips on coming across as more confident. Every number comes from this
// conversation: the times are what was measured (the microphone time is how long it was open for the answers,
// short pauses included), the words are the learner's own, and the scores are the AI's.
// A number that was not measured is not shown.
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Bar, Button, Card, ScoreRing, T, fmtTime } from '@/components/ui';
import { ListenButton } from '@/components/Voice';
import type { CoachTurn, Wrap } from '@/lib/api';
import type { Target } from '@/lib/target';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

export type Fix = NonNullable<CoachTurn['correction']>;
export type ReportStats = {
  /** How long the call lasted, in seconds (a call only). */
  callSec?: number;
  /** How long the learner spoke, added up answer by answer (a call only). */
  spokeSec?: number;
  /** Words the learner said or wrote. */
  words: number;
  /** How many times the learner answered. */
  turns: number;
  /** They typed (a text rehearsal). */
  typed?: boolean;
  /** The call was longer than what the AI reads: its scores and summary are about the last part. */
  partial?: boolean;
};

export function Points({ title, items, color, icon }: { title: string; items: string[]; color: string; icon: keyof typeof Ionicons.glyphMap }) {
  if (!items.length) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <T w="semibold" size={13} color={colors.inkSoft}>{title}</T>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'flex-start' }}>
          <Ionicons name={icon} size={17} color={color} style={{ marginTop: 2 }} />
          <T size={14} style={{ flex: 1 }} content>{x}</T>
        </View>
      ))}
    </View>
  );
}

function Tile({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Ionicons name={icon} size={18} color={colors.brand} />
      <T w="extrabold" size={22} style={{ marginTop: 6 }}>{value}</T>
      <T size={12} color={colors.inkSoft} style={{ marginTop: 1 }}>{label}</T>
    </View>
  );
}

function Head({ icon, color, title }: { icon: keyof typeof Ionicons.glyphMap; color: string; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name={icon} size={18} color={color} />
      <T w="bold" size={15} style={{ flex: 1 }}>{title}</T>
    </View>
  );
}

export function RehearsalReport({ wrap, fixes, stats, target, voiceReady, savedId, onFullReport, onDrill, onAgain, againLabel }: {
  wrap: Wrap;
  fixes: Fix[];
  stats: ReportStats;
  target: Target;
  voiceReady: boolean;
  savedId: string | null;
  onFullReport: () => void;
  onDrill: () => void;
  onAgain: () => void;
  againLabel: string;
}) {
  const { t } = useT();
  const shown = fixes.slice(0, 6);
  const scored = wrap.overall != null;
  return (
    <View style={{ marginTop: 8 }}>
      <LinearGradient colors={['#2A2F55', '#14172C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {scored ? <ScoreRing score={wrap.overall as number} size={86} stroke={8} /> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semibold" size={11} color="rgba(255,255,255,0.7)">{t('YOUR REHEARSAL REPORT')}</T>
            <T w="bold" size={17} color={colors.white} style={{ marginTop: 4, lineHeight: 24 }} content={!!wrap.handled}>{wrap.handled || t('Here is how it went.')}</T>
          </View>
        </View>
        {wrap.summary ? <T size={14} color="rgba(255,255,255,0.86)" style={{ marginTop: 12, lineHeight: 21 }} content>{wrap.summary}</T> : null}
      </LinearGradient>

      <View style={styles.tiles}>
        {stats.callSec != null ? <Tile icon="call" value={fmtTime(stats.callSec)} label={t('Call length')} /> : null}
        {stats.spokeSec ? <Tile icon="mic" value={fmtTime(stats.spokeSec)} label={t('Microphone time')} /> : null}
        <Tile icon="text" value={String(stats.words)} label={t(stats.typed ? 'Words you wrote' : 'Words you said')} />
        <Tile icon="swap-vertical" value={String(stats.turns)} label={t('Your answers')} />
        <Tile icon="construct" value={String(fixes.length)} label={t('Mistakes corrected')} />
      </View>

      {wrap.scores ? (
        <Card style={{ marginTop: 10 }}>
          <Head icon="stats-chart" color={colors.accent} title={t('Your scores')} />
          <View style={{ marginTop: 6 }}>
            <Bar label={t('Grammar')} value={wrap.scores.grammar} color={colors.grammar} />
            <Bar label={t('Vocabulary')} value={wrap.scores.vocabulary} color={colors.accent} />
            <Bar label={t('Fluency')} value={wrap.scores.fluency} color={colors.good} />
            <Bar label={t('Clarity')} value={wrap.scores.clarity} color={colors.brand} />
          </View>
          <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{t(stats.partial ? 'Scored by the AI from the last part of this long call.' : 'Scored by the AI from your words in this rehearsal.')}</T>
        </Card>
      ) : null}

      <Card style={{ marginTop: 10 }}>
        <Head icon="construct" color={colors.grammar} title={t('Your mistakes')} />
        {shown.length ? shown.map((c, i) => (
          <View key={i} style={styles.fix}>
            <T size={13} color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }} content>{c.said}</T>
            <T w="semibold" size={14} style={{ marginTop: 2 }} content>{c.better}</T>
            {c.why ? <T size={12} color={colors.inkSoft} style={{ marginTop: 2 }} content>{c.why}</T> : null}
          </View>
        )) : <T size={14} style={{ marginTop: 8 }}>{t('No mistakes were corrected in this rehearsal.')}</T>}
        {fixes.length > shown.length ? <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{t('The rest are in the full report.')}</T> : null}
      </Card>

      {wrap.confidence?.length ? (
        <Card style={{ marginTop: 10 }}>
          <Head icon="shield-checkmark" color={colors.accent} title={t('How to come across as more confident')} />
          {wrap.confidence.map((x, i) => (
            <View key={i} style={styles.tip}>
              <View style={styles.tipNo}><T w="bold" size={12} color={colors.accent}>{i + 1}</T></View>
              <T size={14} style={{ flex: 1, lineHeight: 21 }} content>{x}</T>
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={{ marginTop: 10 }}>
        <Points title={t('What went well')} items={wrap.wins} color={colors.good} icon="checkmark-circle" />
        <Points title={t('Practice next')} items={wrap.next} color={colors.filler} icon="arrow-up-circle" />
        {wrap.practice.length ? (
          <>
            <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 14 }}>{t('Useful phrases')}</T>
            {wrap.practice.map((p, i) => (
              <View key={i} style={styles.phrase}>
                <T size={14} style={{ flex: 1 }} content>{p}</T>
                {voiceReady ? <ListenButton id={`report-${i}-${p}`} text={p} target={target} compact /> : null}
              </View>
            ))}
          </>
        ) : null}
        {savedId ? (
          <>
            <View style={styles.saved}>
              <Ionicons name="checkmark-circle" size={16} color={colors.good} />
              <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('Saved to your sessions. Your words and fixes now count in your progress.')}</T>
            </View>
            <Button label={t('See the full report')} icon="stats-chart" onPress={onFullReport} style={{ marginTop: 12 }} />
            {fixes.length ? <Button label={t('Practice your fixes')} icon="repeat" variant="secondary" onPress={onDrill} style={{ marginTop: 10 }} /> : null}
          </>
        ) : null}
        <Button label={againLabel} icon="refresh" variant={savedId ? 'secondary' : 'primary'} onPress={onAgain} style={{ marginTop: 10 }} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.lg, padding: 16 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 92, backgroundColor: colors.white, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line },
  fix: { marginTop: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.grammarSoft },
  tip: { flexDirection: 'row', gap: 10, marginTop: 10, alignItems: 'flex-start' },
  tipNo: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  phrase: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  saved: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14 },
});
