// The bottom navigation: a floating bar with five tabs. Record is the main action, so it is always a
// filled brand circle. The selected tab gets a soft pill behind a filled icon; the change animates on
// the native thread. Each tab keeps its own animation, so the bar lays out the same way right to left.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Tabs } from 'expo-router';
import { T, tap } from '@/components/ui';
import { colors, motion, shadowLg } from '@/lib/theme';

type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type Icon = keyof typeof Ionicons.glyphMap;
export const TAB_ICONS: Record<string, [Icon, Icon]> = {
  practice: ['mic', 'mic'],
  home: ['home-outline', 'home'],
  learn: ['barbell-outline', 'barbell'],
  sessions: ['time-outline', 'time'],
  talk: ['chatbubbles-outline', 'chatbubbles'],
};

export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const small = width < 360;
  const routes = state.routes.filter((r) => TAB_ICONS[r.name]);
  const focusedName = state.routes[state.index]?.name;
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.bar} role="tablist">
        {routes.map((route) => {
          const { options } = descriptors[route.key];
          const label = typeof options.title === 'string' ? options.title : route.name;
          const focused = focusedName === route.name;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              tap();
              navigateToTab(route.key);
            }
          };
          return <Item key={route.key} name={route.name} label={label} focused={focused} small={small} onPress={onPress} />;
        })}
      </View>
    </View>
  );
}

function Item({ name, label, focused, small, onPress }: { name: string; label: string; focused: boolean; small: boolean; onPress: () => void }) {
  const [v] = useState(() => new Animated.Value(focused ? 1 : 0));
  useEffect(() => {
    Animated.timing(v, { toValue: focused ? 1 : 0, duration: motion.base, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [focused, v]);
  const [off, on] = TAB_ICONS[name];
  const record = name === 'practice';
  const lift = v.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });
  const pop = v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  return (
    <Pressable
      onPress={onPress}
      role="tab"
      // aria-selected reaches browsers and screen readers on every platform; accessibilityState alone did not on the web.
      aria-selected={focused}
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.item, { opacity: pressed ? 0.75 : 1 }]}
    >
      {record ? (
        <Animated.View style={{ transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }}>
          <LinearGradient colors={['#F4477A', colors.brand]} style={[styles.record, focused && styles.recordOn]}>
            <Ionicons name="mic" size={22} color={colors.white} />
          </LinearGradient>
        </Animated.View>
      ) : (
        <View style={styles.iconBox}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.pill, { opacity: v, transform: [{ scale: pop }] }]} />
          <Animated.View style={{ transform: [{ translateY: lift }] }}>
            <Ionicons name={focused ? on : off} size={22} color={focused ? colors.brand : colors.inkFaint} />
          </Animated.View>
        </View>
      )}
      <T
        w={focused ? 'semibold' : 'medium'}
        size={small ? 10 : 11}
        color={focused ? (record ? colors.brand : colors.ink) : colors.inkFaint}
        numberOfLines={1}
        style={{ marginTop: record ? 2 : 3, maxWidth: '100%' }}
      >
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, paddingHorizontal: 12, paddingTop: 6 },
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 26, paddingVertical: 8, paddingHorizontal: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, ...shadowLg },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52, paddingHorizontal: 2 },
  iconBox: { width: 52, height: 30, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 15, backgroundColor: colors.brandSoft },
  record: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: -14, borderWidth: 3, borderColor: colors.card },
  recordOn: { borderColor: colors.brandSoft },
});

