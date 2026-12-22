// The first thing on a results screen: one thing the learner did well, the one mistake that matters most,
// the better way to say it, why, and one clear action to practice it. Everything comes from the analysis
// that was returned for this session; when a part is missing it is left out, never filled in.
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { T, tap } from './ui';
import { retryFocusFor } from './LearningLoop';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon, tr } from '@/lib/i18n';
import type { Session } from '@/lib/types';

type Top = { kind: 'grammar' | 'vocabulary' | 'filler'; said: string; better: string; why: string };

/** The most important mistake: the first grammar fix the coach listed, then a better word, then the most used filler. */
export function topMistake(s: Session): Top | null {
  const a = s.analysis;
  const g = a.grammar.find((x) => x.quote && x.fix);
  if (g) return { kind: 'grammar', said: g.quote, better: g.fix, why: g.tr?.text || g.explanation || g.issue };
  const v = a.vocabulary.find((x) => x.quote && x.better);
  if (v) return { kind: 'vocabulary', said: v.quote, better: v.better, why: v.explanation };
  const f = [...a.fillers].sort((x, y) => y.count - x.count)[0];
  if (f && f.count >= 2) return { kind: 'filler', said: f.word, better: '', why: '' };
  return null;
}

export function StartHere({ s }: { s: Session }) {
  const router = useRouter();
  const top = topMistake(s);
  const good = s.analysis.strengths[0];
  if (!top && !good) return null;
  // Grammar is practiced in the drill; a better word or a filler gets a second recording (Learning Loop).
  const focus = top && top.kind !== 'grammar' ? retryFocusFor(s) : null;
  const retry = Boolean(focus && focus.kind === top?.kind);
  const practice = !top ? null
    : top.kind === 'grammar' ? () => router.push({ pathname: '/drill', params: { session: s.id } })
    : retry ? () => router.push({ pathname: '/retry/[id]', params: { id: s.id } })
    : null;

  return (
    <View style={styles.card} accessibilityRole="summary">
      <T w="semibold" size={12} color={colors.brand}>{tr('START HERE')}</T>
      {good ? (
        <View style={[styles.line, { marginTop: 10 }]}>
          <Ionicons name="checkmark-circle" size={20} color={colors.good} />
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13} color={colors.good}>{tr('You did well')}</T>
            <T size={14}>{good}</T>
          </View>
        </View>
      ) : null}
      {top ? (
        <View style={[styles.line, { marginTop: 14 }]}>
          <Ionicons name="alert-circle" size={20} color={colors.grammar} />
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13} color={colors.grammar}>{tr('Most important to improve')}</T>
            {top.kind === 'filler' ? (
              <T size={14}>{tr('You said "{word}" often in this recording. A short silent pause sounds more confident.', { word: top.said })}</T>
            ) : (
              <>
                <View style={[styles.said, { marginTop: 6 }]}>
                  <T w="semibold" size={11} color={colors.inkFaint}>{tr('YOU SAID')}</T>
                  <T size={15} color={colors.grammar} content>{top.said}</T>
                </View>
                <View style={[styles.said, styles.better]}>
                  <T w="semibold" size={11} color={colors.good}>{tr('A BETTER WAY')}</T>
                  <T w="semibold" size={15} content>{top.better}</T>
                </View>
                {top.why ? (
                  <View style={styles.why}>
                    <Ionicons name="bulb-outline" size={15} color={colors.violet1} />
                    <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{top.why}</T>
                  </View>
                ) : null}
              </>
            )}
          </View>
        </View>
      ) : null}
      {practice ? (
        <Pressable onPress={() => { tap('medium'); practice(); }} style={({ pressed }) => [styles.cta, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={tr('Practice this now')}>
          <Ionicons name="mic" size={18} color={colors.white} />
          <T w="semibold" size={15} color={colors.white} style={{ flex: 1 }}>{tr('Practice this now')}</T>
          <Ionicons name={dirIcon('arrow-forward')} size={18} color={colors.white} />
        </Pressable>
      ) : null}
      <T size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('Scroll down for the full analysis.')}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 16, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, borderWidth: 1.5, borderColor: colors.brandSoft, ...shadow },
  line: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  said: { backgroundColor: colors.cardMuted, borderRadius: radius.sm, padding: 10, marginTop: 8 },
  better: { backgroundColor: colors.goodSoft },
  why: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 8 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, backgroundColor: colors.brand, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 13 },
});
