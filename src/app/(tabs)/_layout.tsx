import { Redirect, Tabs } from 'expo-router';
import { colors } from '@/lib/theme';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';
import { TabBar } from '@/components/TabBar';
import { useT } from '@/lib/useT';

/**
 * Five tabs: Record (the first thing anyone sees), Home, Practice, Sessions and Talk. Profile is still a
 * route here (so /profile keeps working) but is reached from the avatar on Home, not from the bar.
 */
export default function TabsLayout() {
  // A link straight to a tab (like /profile) from someone new: wait for saved data, then start at the welcome screen.
  const { ready, profile } = useStore();
  const { t } = useT();
  if (!ready) return <Loading />;
  if (!profile) return <Redirect href="/welcome" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg }, animation: 'shift' }}
    >
      <Tabs.Screen name="practice" options={{ title: t('Record') }} />
      <Tabs.Screen name="home" options={{ title: t('Home') }} />
      <Tabs.Screen name="learn" options={{ title: t('Practice') }} />
      <Tabs.Screen name="sessions" options={{ title: t('Sessions') }} />
      <Tabs.Screen name="talk" options={{ title: t('Talk') }} />
      <Tabs.Screen name="profile" options={{ title: t('Profile'), href: null }} />
    </Tabs>
  );
}
