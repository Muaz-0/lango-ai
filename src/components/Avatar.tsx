// The learner's photo in a circle, or their initial on the brand gradient when there is no photo.
import { Image, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { T } from '@/components/ui';
import { colors } from '@/lib/theme';

export function Avatar({ name, photo, size = 48, ring = true }: { name?: string; photo?: string | null; size?: number; ring?: boolean }) {
  const initial = (name || '').trim().charAt(0).toUpperCase() || 'L';
  const inner = size - (ring ? 6 : 0);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: ring ? colors.card : 'transparent', borderWidth: ring ? 2 : 0, borderColor: colors.brandSoft }}>
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: inner, height: inner, borderRadius: inner / 2 }} accessibilityIgnoresInvertColors />
      ) : (
        <LinearGradient colors={['#F4477A', colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: inner, height: inner, borderRadius: inner / 2, alignItems: 'center', justifyContent: 'center' }}>
          <T w="bold" size={Math.round(inner * 0.42)} color={colors.white} style={{ lineHeight: Math.round(inner * 0.56) }}>{initial}</T>
        </LinearGradient>
      )}
    </View>
  );
}
