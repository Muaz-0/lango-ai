import { Redirect, Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform, useWindowDimensions } from 'react-native';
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
  // Six tabs share the width: on phones the labels get a little smaller so whole words fit.
  const { width } = useWindowDimensions();
  const labelSize = width < 360 ? 9 : width < 430 ? 10 : 11;
  if (!ready) return <Loading />;
  if (!profile) return <Redirect href="/welcome" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.inkFaint,
        // The label may use the tab's side padding too, so longer words ("Aufnahme", "Conversar") are not cut off.
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: labelSize, marginHorizontal: -6, maxWidth: '122%' },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line, ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8 } : {}) },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t('Home'), tabBarIcon: icon('stats-chart') }} />
      <Tabs.Screen name="practice" options={{ title: t('Record'), tabBarIcon: icon('mic') }} />
      <Tabs.Screen name="learn" options={{ title: t('Practice'), tabBarIcon: icon('barbell') }} />
      <Tabs.Screen name="sessions" options={{ title: t('Sessions'), tabBarIcon: icon('time') }} />
      <Tabs.Screen name="talk" options={{ title: t('Talk'), tabBarIcon: icon('chatbubbles') }} />
      <Tabs.Screen name="profile" options={{ title: t('Profile'), tabBarIcon: icon('person-circle') }} />
    </Tabs>
  );
}
