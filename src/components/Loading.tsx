import { ActivityIndicator, Text, View } from 'react-native';
import { colors } from '@/lib/theme';
import { Logo } from './ui';

/** Shown while the app starts, so nobody ever sees a blank screen. Uses system fonts on purpose. */
export function Loading({ label = 'Getting your coach ready' }: { label?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', gap: 18 }} accessibilityRole="progressbar" accessibilityLabel={label}>
      <Logo size={84} />
      <Text style={{ color: colors.white, fontSize: 26, fontWeight: '700' }}>Lango AI</Text>
      <ActivityIndicator color={colors.white} />
      <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 14 }}>{label}</Text>
    </View>
  );
}
