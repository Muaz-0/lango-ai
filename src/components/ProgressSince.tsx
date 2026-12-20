// Results screen: what changed since the learner's previous spoken session in the same language,
// counted from what each recording shows (see progress.ts). Nothing here asks the AI again.
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Card, SectionTitle, T } from './ui';
import { compareWithPrevious, type MetricKey } from '@/lib/progress';
import { useStore } from '@/lib/store';
import { arDate, dirIcon, isRTL, latinDate, tr } from '@/lib/i18n';
import { asTarget } from '@/lib/target';
import { colors } from '@/lib/theme';
import type { Session } from '@/lib/types';

const METRIC_LABEL: Record<MetricKey, string> = {
  fillers: 'Filler words',
  grammar: 'Grammar fixes needed',
  wording: 'Better word suggestions',
  variety: 'Word variety',
  pauses: 'Pauses over 2 seconds',
  restarts: 'Restarted words',
  hedges: 'Hedging phrases (I think, maybe)',
};

function fmtDay(d: Date) {
  if (isRTL()) return arDate(d);
  return latinDate(d)?.date ?? d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ProgressSince({ s }: { s: Session }) {
  const { sessions } = useStore();
  const cmp = useMemo(() => compareWithPrevious(s, sessions), [s, sessions]);
  if (s.source !== 'voice') return null;

  if (!cmp) {
    const first = !sessions.some((x) => x.source === 'voice' && asTarget(x.target) === asTarget(s.target) && x.createdAt < s.createdAt);
    return (
      <>
        <SectionTitle>{tr('Your progress')}</SectionTitle>
        <Card muted>
          <View style={styles.rowTop}>
            <Ionicons name="flag-outline" size={18} color={colors.inkSoft} />
            <T size={14} color={colors.inkSoft} style={{ flex: 1 }}>
              {tr(first ? 'This is your starting point. Your next sessions will be compared with this one.' : 'This session or the one before it was too short to compare fairly.')}
            </T>
          </View>
        </Card>
      </>
    );
  }

  return (
    <>
      <SectionTitle>{tr('Since your last session')}</SectionTitle>
      <Card>
        {cmp.improved.length ? (
          <>
            <T w="bold" size={13} color={colors.good}>{tr('IMPROVED')}</T>
            {cmp.improved.map((c) => <ChangeRow key={c.key} label={tr(METRIC_LABEL[c.key])} before={c.before} after={c.after} color={colors.good} />)}
          </>
        ) : (
          <T size={14} color={colors.inkSoft}>{tr('No clear change yet compared with your last session. That is normal: habits take a few tries.')}</T>
        )}
        {cmp.slipped.length ? (
          <>
            <T w="bold" size={13} color={colors.inkFaint} style={{ marginTop: 14 }}>{tr('A LITTLE HIGHER THIS TIME')}</T>
            {cmp.slipped.map((c) => <ChangeRow key={c.key} label={tr(METRIC_LABEL[c.key])} before={c.before} after={c.after} color={colors.inkFaint} />)}
          </>
        ) : null}
        <T size={11} color={colors.inkFaint} style={{ marginTop: 12 }}>{tr('Compared with your session from {date}, by counting what each recording shows.', { date: fmtDay(new Date(cmp.previous.createdAt)) })}</T>
      </Card>
    </>
  );
}

function ChangeRow({ label, before, after, color }: { label: string; before: string; after: string; color: string }) {
  return (
    <View style={{ marginTop: 6 }}>
      <T w="medium" size={14}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <T size={13} color={colors.inkSoft}>{before}</T>
        <Ionicons name={dirIcon('arrow-forward')} size={13} color={color} />
        <T w="semibold" size={13} color={color}>{after}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rowTop: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
