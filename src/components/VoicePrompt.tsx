// The offer on Home to set up voice recognition. It only links to the voice page (where the notice is read
// and agreed to) and can be put away for good with "Not now". It calls nothing and records nothing.
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { T, tap } from '@/components/ui';
import { hasApi } from '@/lib/api';
import { useStore } from '@/lib/store';
import { colors, radius, shadow, space } from '@/lib/theme';
import { useT } from '@/lib/useT';

export function VoicePrompt() {
  const router = useRouter();
  const { t } = useT();
  const { profile, patchProfile } = useStore();
  // Gone once a voiceprint exists (or was deleted: that learner knows where the page is) or the offer was skipped.
  if (!hasApi || !profile || profile.voiceId !== undefined || profile.voicePromptOff) return null;
  return (
    <View style={styles.card}>
      <View style={styles.icon}><Ionicons name="finger-print" size={22} color={colors.brand} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={15}>{t('Teach Lango your voice')}</T>
        <T size={13} color={colors.inkSoft}>{t('Read five short sentences. Then Lango coaches only you, even when other people talk.')}</T>
        <View style={styles.actions}>
          <Pressable onPress={() => { tap(); router.push('/voice'); }} style={({ pressed }) => [styles.go, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
            <T w="semibold" size={14} color={colors.white}>{t('Set it up')}</T>
          </Pressable>
          <Pressable onPress={() => { tap(); patchProfile({ voicePromptOff: Date.now() }); }} style={styles.skip} accessibilityRole="button">
            <T w="semibold" size={14} color={colors.inkSoft}>{t('Not now')}</T>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', backgroundColor: colors.card, borderRadius: radius.md, padding: space.lg, marginTop: space.md, ...shadow },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.md },
  go: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  skip: { minHeight: 44, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
});
