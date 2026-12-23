// The bottom navigation: a floating bar with five places, Home, Practice, RECORD, Progress and Profile.
// Record is the middle one of five equal columns, so it sits exactly in the centre on every width. It is a
// raised coral circle with a white microphone, part of this bar (not a button floating over the screen).
// It only opens the Record screen: recording itself starts with a tap there.
// The selected tab gets a soft pill behind a filled icon; the change animates on the native thread. Each
// tab keeps its own animation, so the bar lays out the same way right to left. Talk is not in the bar and
// lights up Practice, the tab it belongs to.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, type Tabs } from 'expo-router';
import { T, tap } from '@/components/ui';
import { colors, motion, shadowLg } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useRecordingNow } from '@/lib/recordingSignal';
import { guideTarget, type GuideKey } from '@/lib/guide';

type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type Route = BottomTabBarProps['state']['routes'][number];
type Icon = keyof typeof Ionicons.glyphMap;
export const TAB_ICONS: Record<string, [Icon, Icon]> = {
  home: ['home-outline', 'home'],
  learn: ['barbell-outline', 'barbell'],
  performance: ['stats-chart-outline', 'stats-chart'],
  profile: ['person-circle-outline', 'person-circle'],
};
/** The route of the Record screen. Its URL stays /practice. */
const RECORD = 'practice';
const BELONGS: Record<string, string> = { talk: 'learn' };
const WEB = Platform.OS === 'web';

export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const small = width < 360;
  const routes = state.routes.filter((r) => TAB_ICONS[r.name]);
  const record = state.routes.find((r) => r.name === RECORD);
  const current = state.routes[state.index]?.name;
  const focusedName = BELONGS[current] ?? current;
  // A screen opened over the tabs (a session, the weekly report) hides this bar, and the Record button rests.
  const pathname = usePathname();
  const onView = state.routes.some((r) => pathname === `/${r.name}`);
  const press = (route: Route) => () => {
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (current !== route.name && !event.defaultPrevented) {
      tap(route.name === RECORD ? 'medium' : 'light');
      navigateToTab(route.key);
    }
  };
  const label = (route: Route) => {
    const { options } = descriptors[route.key];
    return typeof options.title === 'string' ? options.title : route.name;
  };
  const item = (route: Route) => (
    <Item key={route.key} name={route.name} label={label(route)} focused={focusedName === route.name} small={small} onPress={press(route)} />
  );
  // Two tabs, Record, two tabs: five equal columns, so the middle of Record is the middle of the bar.
  const half = Math.ceil(routes.length / 2);
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.bar} role="tablist">
        {routes.slice(0, half).map(item)}
        {record ? <RecordItem label={label(record)} focused={current === RECORD} small={small} onView={onView} turn={current} onPress={press(record)} /> : null}
        {routes.slice(half).map(item)}
      </View>
    </View>
  );
}

function Item({ name, label, focused, small, onPress }: { name: string; label: string; focused: boolean; small: boolean; onPress: () => void }) {
  const [v] = useState(() => new Animated.Value(focused ? 1 : 0));
  useEffect(() => {
    Animated.timing(v, { toValue: focused ? 1 : 0, duration: motion.base, easing: Easing.out(Easing.cubic), useNativeDriver: !WEB }).start();
  }, [focused, v]);
  const [off, on] = TAB_ICONS[name];
  const lift = v.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });
  const pop = v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  return (
    <Pressable
      // The guide points at this tab when it explains it.
      ref={guideTarget(`tab-${name}` as GuideKey)}
      onPress={onPress}
      role="tab"
      // aria-selected reaches browsers and screen readers on every platform; accessibilityState alone did not on the web.
      aria-selected={focused}
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.item, { opacity: pressed ? 0.75 : 1 }]}
    >
      <View style={styles.iconBox}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.pill, { opacity: v, transform: [{ scale: pop }] }]} />
        <Animated.View style={{ transform: [{ translateY: lift }] }}>
          <Ionicons name={focused ? on : off} size={22} color={focused ? colors.brand : colors.inkFaint} />
        </Animated.View>
      </View>
      <TabLabel label={label} focused={focused} small={small} />
    </Pressable>
  );
}

function TabLabel({ label, focused, small }: { label: string; focused: boolean; small: boolean }) {
  return (
    <T w={focused ? 'semibold' : 'medium'} size={small ? 10 : 11} color={focused ? colors.ink : colors.inkFaint} numberOfLines={1} style={{ marginTop: 3, maxWidth: '100%' }}>
      {label}
    </T>
  );
}

const BARS = [0.45, 0.8, 1, 0.65, 0.4];

/**
 * The centre action. Idle: a soft coral ring breathes out from the circle three times when a tab opens. While the Record
 * screen is recording: the microphone becomes a moving waveform. Both run off the JS thread (the native
 * driver on phones, CSS in browsers), stop with reduced motion, and the idle one stops whenever the bar is
 * covered by another screen or Record is already open.
 */
function RecordItem({ label, focused, small, onView, turn, onPress }: { label: string; focused: boolean; small: boolean; onView: boolean; turn: string; onPress: () => void }) {
  const reduced = useReducedMotion();
  const recording = useRecordingNow();
  const size = small ? 50 : 54;
  const idle = onView && !focused && !recording && !reduced;
  const wave = onView && recording && !reduced;
  const [pulse] = useState(() => new Animated.Value(0));
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (WEB || !idle) { pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.delay(1400),
    ]), { iterations: 3 });
    loop.start();
    return () => loop.stop();
  }, [idle, pulse, turn]);
  useEffect(() => {
    if (WEB || !wave) { beat.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(beat, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [wave, beat]);

  const round = { width: size, height: size, borderRadius: size / 2 };
  const halo = WEB
    ? (idle ? web.halo : null)
    : { opacity: pulse.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.38, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.34] }) }] };
  return (
    <Pressable
      onPress={onPress}
      role="tab"
      aria-selected={focused}
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      hitSlop={{ top: 18 }}
      style={({ pressed }) => [styles.item, { transform: [{ scale: pressed ? 0.96 : 1 }] }]}
    >
      <View style={styles.iconBox}>
        {/* The guide points at the round button itself. */}
        <View ref={guideTarget('tab-practice')} collapsable={false} style={[styles.raised, round, { left: (52 - size) / 2 }]}>
          <Animated.View key={WEB ? turn : undefined} style={[StyleSheet.absoluteFill, styles.halo, { borderRadius: size / 2 }, halo]} />
          <View style={[styles.record, round]}>
            {recording ? (
              <View style={styles.wave}>
                {BARS.map((k, i) => (
                  <Animated.View
                    key={i}
                    style={[
                      styles.waveBar,
                      WEB
                        ? (wave ? [web.bar, { animationDelay: `${-i * 170}ms` } as object] : { transform: [{ scaleY: k }] })
                        : { transform: [{ scaleY: wave ? beat.interpolate({ inputRange: [0, 0.5, 1], outputRange: i % 2 ? [k, 0.3, k] : [0.3, k, 0.3] }) : k }] },
                    ]}
                  />
                ))}
              </View>
            ) : (
              <Ionicons name="mic" size={small ? 24 : 26} color={colors.white} />
            )}
          </View>
        </View>
      </View>
      <TabLabel label={label} focused={focused} small={small} />
    </Pressable>
  );
}

// Browsers animate these themselves (CSS keyframes, which react-native-web takes from a style sheet), so an
// idle bar costs no JavaScript at all. The halo breathes three times when a tab opens and then rests, so a
// screen that is only being read is not redrawn for ever. Phones never read these two styles.
const web = StyleSheet.create({
  halo: { animationKeyframes: [{ '0%': { opacity: 0, transform: 'scale(1)' }, '8%': { opacity: 0.38 }, '56%': { opacity: 0, transform: 'scale(1.34)' }, '100%': { opacity: 0, transform: 'scale(1.34)' } }], animationDuration: '3200ms', animationIterationCount: 3, animationTimingFunction: 'ease-out' },
  bar: { animationKeyframes: [{ '0%': { transform: 'scaleY(0.3)' }, '50%': { transform: 'scaleY(1)' }, '100%': { transform: 'scaleY(0.3)' } }], animationDuration: '900ms', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
} as Record<'halo' | 'bar', object>);

const recordShadow = Platform.select({
  web: { boxShadow: '0 8px 18px rgba(236,45,94,0.38)' } as object,
  default: { shadowColor: colors.brand, shadowOpacity: 0.38, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
}) as object;

const styles = StyleSheet.create({
  // The top padding is the room the raised Record button needs, so it is never cut off and its whole circle can be tapped.
  wrap: { backgroundColor: colors.bg, paddingHorizontal: 12, paddingTop: 18 },
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 26, paddingVertical: 8, paddingHorizontal: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, ...shadowLg },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52, paddingHorizontal: 2 },
  iconBox: { width: 52, height: 30, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 15, backgroundColor: colors.brandSoft },
  // Stands on the same line as the other icons and rises above the bar.
  raised: { position: 'absolute', bottom: -1 },
  // Invisible until the idle animation shows it.
  halo: { backgroundColor: colors.brand, opacity: 0 },
  record: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand, borderWidth: 3, borderColor: colors.card, ...recordShadow },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 22 },
  waveBar: { width: 3, height: 22, borderRadius: 1.5, backgroundColor: colors.white },
});
