// Practice library: every paragraph the learner mastered, plus the ones still in progress.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtDate, tap } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { dirIcon, tr } from '@/lib/i18n';
import type { Mastery } from '@/lib/types';

export default function Library() {
  const { ready, mastery } = useStore();
  const router = useRouter();
  if (!ready) return <Loading />;
  const mastered = mastery.filter((m) => m.status === 'mastered').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  const open = mastery.filter((m) => m.status !== 'mastered' && m.items.some((i) => i.attempts > 0));
  const fixes = mastery.reduce((a, m) => a + m.items.filter((i) => i.verified).length, 0);

  return (
    <Screen>
      <Header title={tr('Practice library')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <View style={styles.stats}>
          <Stat icon="trophy" color={colors.gold} value={mastered.length} label={tr('Paragraphs mastered')} />
          <Stat icon="checkmark-circle" color={colors.good} value={fixes} label={tr('Fixes said right')} />
        </View>

        {mastered.length ? (
          <>
            <SectionTitle>{tr('Mastered')}</SectionTitle>
            {mastered.map((m) => <Row key={m.id} m={m} onPress={() => router.push({ pathname: '/library/[id]', params: { id: m.sessionId } })} />)}
          </>
        ) : (
          <Card style={{ marginTop: 18, alignItems: 'center', paddingVertical: 26 }}>
            <Ionicons name="trophy-outline" size={34} color={colors.inkFaint} />
            <T w="semibold" size={16} style={{ marginTop: 10, textAlign: 'center' }}>{tr('No mastered paragraphs yet')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{tr('Open a session with grammar fixes and tap "Master this session". Paragraphs you master are kept here.')}</T>
            <Button label={tr('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          </Card>
        )}

        {open.length ? (
          <>
            <SectionTitle>{tr('In progress')}</SectionTitle>
            {open.map((m) => <Row key={m.id} m={m} onPress={() => router.push({ pathname: '/master/[id]', params: { id: m.sessionId } })} />)}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Stat({ icon, color, value, label }: { icon: string; color: string; value: number; label: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', paddingVertical: 16 }}>
      <Ionicons name={icon as any} size={22} color={color} />
      <T w="bold" size={24} style={{ marginTop: 4 }}>{value}</T>
      <T size={12} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
    </Card>
  );
}

function Row({ m, onPress }: { m: Mastery; onPress: () => void }) {
  const done = m.items.filter((i) => i.verified).length;
  const mastered = m.status === 'mastered';
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
      <View style={[styles.badge, { backgroundColor: mastered ? colors.goldSoft : colors.brandSoft }]}>
        <Ionicons name={mastered ? 'trophy' : 'ribbon-outline'} size={20} color={mastered ? colors.gold : colors.brand} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="medium" size={14} numberOfLines={2} content>{m.corrected}</T>
        <T size={12} color={colors.inkFaint} style={{ marginTop: 2 }}>
          {mastered ? tr('Mastered {date}', { date: fmtDate(m.completedAt || m.updatedAt) }) : tr('{n} of {total} fixes done', { n: done, total: m.items.length })}
          {mastered && (m.rounds || 1) > 1 ? ` · ${tr('{n} times', { n: m.rounds || 1 })}` : ''}
        </T>
      </View>
      <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginBottom: 10 },
  badge: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
