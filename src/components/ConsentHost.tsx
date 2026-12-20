// The one-time question "may Lango send your voice or text to the AI services?", shown inside the page on the web.
// It replaces the browser's confirm(), which some browsers answer with "no" without ever showing it.
import { useEffect, useSyncExternalStore } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, T } from '@/components/ui';
import { consentQuestion, consentText, PRIVACY_URL } from '@/lib/consent';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export function ConsentHost() {
  const { t } = useT();
  const open = useSyncExternalStore(consentQuestion.subscribe, consentQuestion.open, consentQuestion.open);
  useEffect(() => (Platform.OS === 'web' ? consentQuestion.mount() : undefined), []);
  if (Platform.OS !== 'web') return null;
  const no = () => consentQuestion.answer(false);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={no} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={no} accessibilityLabel={t('Not now')} />
        <View style={styles.card} accessibilityViewIsModal accessibilityRole="alert">
          <View style={styles.icon}><Ionicons name="shield-checkmark" size={26} color={colors.white} /></View>
          <T w="bold" size={19} style={{ textAlign: 'center', marginTop: 12 }}>{t(consentText.title)}</T>
          <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 8, lineHeight: 21 }}>{t(consentText.message)}</T>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} style={{ alignSelf: 'center', padding: 6, marginTop: 4 }} accessibilityRole="link">
            <T w="semibold" size={13} color={colors.brand}>{t('Privacy policy')}</T>
          </Pressable>
          <Button label={t('I agree')} icon="checkmark" onPress={() => consentQuestion.answer(true)} style={{ marginTop: 12 }} />
          <Pressable onPress={no} style={{ alignSelf: 'center', padding: 10, marginTop: 4 }} accessibilityRole="button">
            <T w="semibold" size={14} color={colors.inkFaint}>{t('Not now')}</T>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,22,40,0.45)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius.lg, padding: 22, ...shadow },
  icon: { alignSelf: 'center', width: 52, height: 52, borderRadius: 26, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
