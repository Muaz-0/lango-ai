// One mastered paragraph: both texts, both full recordings, and every fix before and after.
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, T, fmtDate } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { Compare } from '@/components/Compare';
import { useStore } from '@/lib/store';
import { stopClip } from '@/lib/clips';
import { colors } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { useEffect } from 'react';

export default function LibraryItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, mastery } = useStore();
  const router = useRouter();
  useEffect(() => () => stopClip(), []);
  if (!ready) return <Loading />;
  const m = mastery.find((x) => x.sessionId === id);
  if (!m) {
    return (
      <Screen>
        <Header title={tr('Practice library')} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17}>{tr('This paragraph is no longer here')}</T>
          <Button label={tr('Open my practice library')} onPress={() => router.replace('/library')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }
  const mastered = m.status === 'mastered';
  return (
    <Screen>
      <Header title={tr('Mastered paragraph')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/library'))} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: mastered ? colors.goldSoft : colors.brandSoft }}>
          <Ionicons name={mastered ? 'trophy' : 'ribbon-outline'} size={26} color={mastered ? colors.gold : colors.brand} />
          <View style={{ flex: 1 }}>
            <T w="bold" size={15}>{mastered ? tr('Mastered {date}', { date: fmtDate(m.completedAt || m.updatedAt) }) : tr('In progress')}</T>
            <T size={13} color={colors.inkSoft}>
              {m.items.length === 1 ? tr('1 fix') : tr('{n} fixes', { n: m.items.length })}{m.rounds && m.rounds > 1 ? ` · ${tr('{n} times', { n: m.rounds })}` : ''}{m.final?.live ? ` · ${tr('followed live')}` : ''}
            </T>
          </View>
        </Card>
        <Compare m={m} />
        <Button label={tr('Repeat the paragraph challenge')} icon="refresh" onPress={() => router.push({ pathname: '/master/[id]', params: { id: m.sessionId, again: '1' } })} style={{ marginTop: 18 }} />
      </ScrollView>
    </Screen>
  );
}
