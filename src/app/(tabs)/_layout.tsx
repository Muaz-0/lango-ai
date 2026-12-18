import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';
import { colors, fonts } from '@/lib/theme';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';
import { useT } from '@/lib/useT';

function icon(name: keyof typeof Ionicons.glyphMap) {
  function TabIcon({ color, size }: { color: any; size: number }) {
    return <Ionicons name={name} size={size} color={color as string} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  // A link straight to a tab (like /profile) from someone new: wait for saved data, then start at the welcome screen.
  const { ready, profile } = useStore();
  const { t } = useT();
  if (!ready) return <Loading />;
  if (!profile) return <Redirect href="/welcome" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.inkFaint,
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line, ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8 } : {}) },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t('Dashboard'), tabBarIcon: icon('stats-chart') }} />
      <Tabs.Screen name="practice" options={{ title: t('Record'), tabBarIcon: icon('mic') }} />
      <Tabs.Screen name="sessions" options={{ title: t('Sessions'), tabBarIcon: icon('time') }} />
      <Tabs.Screen name="talk" options={{ title: t('Talk'), tabBarIcon: icon('chatbubbles') }} />
      <Tabs.Screen name="profile" options={{ title: t('Profile'), tabBarIcon: icon('person-circle') }} />
    </Tabs>
  );
}
