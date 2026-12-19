// Paragraph Mastery on the results screen: where the learner is, and the way in.
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, SectionTitle, T, fmtDate } from './ui';
import { colors, radius } from '@/lib/theme';
import { ltr, tr } from '@/lib/i18n';
import { masteryItems } from '@/lib/mastery';
import type { Session } from '@/lib/types';

/** True when this session has corrections to master. */
export function canMaster(s: Session) {
  return s.source === 'voice' && (!!s.mastery || masteryItems(s).length > 0);
}

export function MasteryCard({ s }: { s: Session }) {
  const router = useRouter();
  if (!canMaster(s)) return null;
  const m = s.mastery;
  const total = m ? m.items.length : masteryItems(s).length;
  const practiced = m ? m.items.filter((i) => i.practice).length : 0;
  const open = (view?: string) => router.push({ pathname: '/mastery/[id]', params: { id: s.id, ...(view ? { view } : null) } });
  return (
    <>
      <SectionTitle>{tr('Paragraph Mastery')}</SectionTitle>
      {m?.masteredAt ? (
        <Card style={{ gap: 10, borderWidth: 1.5, borderColor: colors.gold }}>
          <View style={styles.row}>
            <View style={[styles.icon, { backgroundColor: colors.goldSoft }]}><Ionicons name="trophy" size={22} color={colors.gold} /></View>
            <View style={{ flex: 1 }}>
              <T w="bold" size={16}>{tr('Paragraph Mastered')}</T>
              <T size={13} color={colors.inkSoft}>{ltr('100/100')} · {fmtDate(m.masteredAt)}</T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Button label={tr('Hear the difference')} icon="swap-horizontal" variant="secondary" onPress={() => open('compare')} style={{ flexGrow: 1 }} />
            <Button label={tr('Repeat the challenge')} icon="refresh" variant="ghost" onPress={() => open('read')} style={{ flexGrow: 1 }} />
          </View>
        </Card>
      ) : (
        <Card style={{ gap: 10 }}>
          <View style={styles.row}>
            <View style={[styles.icon, { backgroundColor: colors.brandSoft }]}><Ionicons name="ribbon" size={22} color={colors.brand} /></View>
            <View style={{ flex: 1 }}>
              <T w="bold" size={16}>{m ? tr('{n} of {total} practiced', { n: practiced, total }) : total === 1 ? tr('1 mistake to master') : tr('{n} mistakes to master', { n: total })}</T>
              <T size={13} color={colors.inkSoft}>{tr('Hear each mistake in your own recording, practice the fix, then read the whole paragraph again.')}</T>
            </View>
          </View>
          {m?.attempts.length ? (
            <T size={12} color={colors.inkFaint}>{tr('Last reading: {n} of {total} corrections confirmed', { n: m.attempts[m.attempts.length - 1].verified.length, total })}</T>
          ) : null}
          <Button label={m ? tr('Continue') : tr('Master this paragraph')} icon="arrow-forward" onPress={() => open()} />
        </Card>
      )}
    </>
  );
}

/** A small badge for the history list. */
export function MasteredBadge() {
  return (
    <View style={styles.badge} accessibilityLabel={tr('Paragraph Mastered')}>
      <Ionicons name="trophy" size={11} color={colors.goldInk} />
      <T w="semibold" size={11} color={colors.goldInk}>{tr('Mastered')}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.goldSoft, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
});
