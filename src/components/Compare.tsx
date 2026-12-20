// Before and after for a whole paragraph: both full recordings in the learner's own voice,
// both texts, and every fix with its original and corrected audio.
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Card, SectionTitle, T, fmtDate } from './ui';
import { AudioButton } from './AudioButton';
import { colors, radius } from '@/lib/theme';
import { mostlyArabic, tr } from '@/lib/i18n';
import type { Mastery } from '@/lib/types';

export function Compare({ m }: { m: Mastery }) {
  const final = m.final;
  return (
    <>
      <SectionTitle>{tr('Original vs final recording')}</SectionTitle>
      <View style={styles.pair}>
        <Card style={[styles.half, { borderTopColor: colors.grammar }]}>
          <T w="bold" size={12} color={colors.grammar}>{tr('ORIGINAL RECORDING')}</T>
          <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{fmtDate(m.createdAt)}</T>
          <AudioButton id={`orig-${m.id}`} audio={m.originalAudio} label={tr('Play original')} tone="bad" missing={tr('You typed this paragraph, so there is no original recording.')} />
          <Marked text={m.original} quotes={m.items.map((i) => i.quote)} />
        </Card>
        <Card style={[styles.half, { borderTopColor: colors.good }]}>
          <T w="bold" size={12} color={colors.good}>{tr('FINAL RECORDING')}</T>
          <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{final ? fmtDate(final.at) : ''}</T>
          <AudioButton id={`final-${m.id}`} audio={final?.audio} label={tr('Play final')} tone="good" missing={tr('The final recording could not be kept on this device.')} />
          <Marked text={m.corrected} quotes={m.items.map((i) => i.fix)} good />
          {final?.transcript ? (
            <>
              <T w="semibold" size={11} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('WE HEARD')}</T>
              <T size={13} color={colors.inkSoft} content>{final.transcript}</T>
            </>
          ) : null}
        </Card>
      </View>

      <SectionTitle>{tr('Each fix, before and after')}</SectionTitle>
      {m.items.map((it, i) => (
        <Card key={i} style={{ marginBottom: 10 }}>
          <T w="semibold" size={13} color={colors.inkSoft}>{it.issue}</T>
          <View style={styles.row}>
            <Ionicons name="close-circle" size={18} color={colors.grammar} />
            <T size={14} color={colors.grammar} style={{ flex: 1, textDecorationLine: 'line-through' }} content>{it.quote}</T>
          </View>
          <View style={styles.row}>
            <Ionicons name="checkmark-circle" size={18} color={colors.good} />
            <T w="semibold" size={14} color={colors.good} style={{ flex: 1 }} content>{it.fix}</T>
          </View>
          <View style={styles.buttons}>
            <AudioButton id={`b-${m.id}-${i}`} audio={it.span ? m.originalAudio : null} start={it.span?.start} end={it.span?.end} label={tr('Before')} tone="bad" missing={tr('No original audio')} />
            <AudioButton id={`a-${m.id}-${i}`} audio={it.audioVerified ? it.audio : null} label={tr('After')} tone="good" missing={tr('No corrected audio')} />
          </View>
        </Card>
      ))}
    </>
  );
}

/** The paragraph with the given phrases highlighted (red mistakes, or green fixes). */
function Marked({ text, quotes, good }: { text: string; quotes: string[]; good?: boolean }) {
  const parts: { t: string; hit: boolean }[] = [];
  let rest = text;
  const lower = () => rest.toLowerCase();
  const list = quotes.filter(Boolean);
  // Mark each phrase once, in reading order.
  while (rest) {
    let best: { at: number; len: number } | null = null;
    for (const q of list) {
      const at = lower().indexOf(q.toLowerCase());
      if (at >= 0 && (!best || at < best.at)) best = { at, len: q.length };
    }
    if (!best) { parts.push({ t: rest, hit: false }); break; }
    if (best.at) parts.push({ t: rest.slice(0, best.at), hit: false });
    parts.push({ t: rest.slice(best.at, best.at + best.len), hit: true });
    rest = rest.slice(best.at + best.len);
  }
  const ar = mostlyArabic(text);
  return (
    <T size={14} style={{ marginTop: 10, lineHeight: ar ? 26 : 22 }} content>
      {parts.map((p, i) => (p.hit ? <Text key={i} style={{ color: good ? colors.good : colors.grammar, backgroundColor: good ? colors.goodSoft : colors.grammarSoft, fontWeight: '600' }}>{p.t}</Text> : p.t))}
    </T>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexGrow: 1, flexBasis: 260, borderTopWidth: 4, borderRadius: radius.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
});
