import { Redirect, Tabs } from 'expo-router';
import { colors } from '@/lib/theme';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';
import { TabBar } from '@/components/TabBar';
import { useT } from '@/lib/useT';

/**
 * Four tabs, one purpose each: Home (start here), Practice (improve), Progress (My performance) and Profile,
 * with Record (/practice) as the raised button in the middle of the bar (the bar itself puts it there; see
 * TabBar). Talk stays a route in this group, so its links keep working, and is opened from Practice.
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
      <Tabs.Screen name="home" options={{ title: t('Home') }} />
      <Tabs.Screen name="learn" options={{ title: t('Practice') }} />
      <Tabs.Screen name="performance" options={{ title: t('Progress') }} />
      <Tabs.Screen name="profile" options={{ title: t('Profile') }} />
      <Tabs.Screen name="practice" options={{ title: t('Record'), href: null }} />
      <Tabs.Screen name="talk" options={{ title: t('Talk'), href: null }} />
    </Tabs>
  );
}
