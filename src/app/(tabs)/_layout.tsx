import { Redirect, Tabs } from 'expo-router';
import { colors } from '@/lib/theme';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';
import { TabBar } from '@/components/TabBar';
import { useT } from '@/lib/useT';

/**
 * Four tabs, one purpose each: Home (start here), Practice (improve), Records (past sessions) and Profile.
 * Record (/practice) and Talk stay routes in this group, so their links keep working, but they are opened
 * from Home's main button and from Practice rather than from the bar.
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
      <Tabs.Screen name="sessions" options={{ title: t('Records') }} />
      <Tabs.Screen name="profile" options={{ title: t('Profile') }} />
      <Tabs.Screen name="practice" options={{ title: t('Record'), href: null }} />
      <Tabs.Screen name="talk" options={{ title: t('Talk'), href: null }} />
    </Tabs>
  );
}
