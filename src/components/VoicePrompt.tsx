// The voice recognition panel that comes up on Home, once, after the welcome. It only links to the voice page
// (where the one consent line is read and agreed to) and is put away for good with "Not now" or "Set it up" (the page stays in Profile). It calls nothing
// and records nothing.
import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { T, tap } from '@/components/ui';
import { hasApi } from '@/lib/api';
import { useGuide } from '@/lib/guide';
import type { Profile } from '@/lib/types';
import { hideVoiceOffer, useVoiceOfferHidden, useVoiceServer, useVoiceServerAsking } from '@/lib/voiceServer';
import { useStore } from '@/lib/store';
import { colors, radius, space } from '@/lib/theme';
import { useT } from '@/lib/useT';

/** The panel still has to be answered: no voiceprint was ever made here and the offer was not put away. */
const due = (p: Profile | null | undefined): boolean => hasApi && !!p && p.voiceId === undefined && !p.voicePromptOff;

/** True while the panel is going to be shown: it is due and the server is known to have voice recognition set up. */
export function useVoiceOffer(p: Profile | null | undefined): boolean {
  const server = useVoiceServer();
  const hidden = useVoiceOfferHidden();
  return due(p) && server === true && !hidden;
}

/** True while the answer that decides the offer is still on its way: the tour waits for it. */
export function useVoiceOfferPending(p: Profile | null | undefined): boolean {
  const asking = useVoiceServerAsking();
  return due(p) && asking;
}

export function VoicePrompt() {
  const router = useRouter();
  const { t } = useT();
  const { profile, patchProfile } = useStore();
  // Only while Home is the screen in front, so it never covers another tab or page.
  const [front, setFront] = useState(false);
  useFocusEffect(useCallback(() => { setFront(true); return () => setFront(false); }, []));
  // It waits for the welcome to finish and never sits on top of the guide.
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const guide = useGuide();
  const offer = useVoiceOffer(profile);
  // Gone once a voiceprint exists (or was deleted: that learner knows where the page is) or the offer was skipped.
  if (!offer || welcome === '1' || guide) return null;
  const later = () => { tap(); patchProfile({ voicePromptOff: Date.now() }); };
  return (
    <Modal visible={front} transparent animationType="fade" onRequestClose={() => { setFront(false); hideVoiceOffer(); }} statusBarTranslucent>
      <View style={styles.shade}>
        <View style={styles.panel} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.inside} showsVerticalScrollIndicator={false} bounces={false}>
          <View style={styles.icon}><Ionicons name="finger-print" size={64} color={colors.white} /></View>
          <T w="bold" size={24} style={styles.center} accessibilityRole="header">{t('Teach Lango your voice')}</T>
          <T size={16} color={colors.inkSoft} style={[styles.center, { marginTop: space.sm, lineHeight: 22 }]}>{t('So Lango knows which voice is yours and coaches only you.')}</T>
          <Pressable onPress={() => { tap(); setFront(false); patchProfile({ voicePromptOff: Date.now() }); router.push('/voice'); }} style={({ pressed }) => [styles.go, { opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
            <T w="semibold" size={16} color={colors.white}>{t('Set it up')}</T>
          </Pressable>
          <Pressable onPress={later} style={styles.skip} accessibilityRole="button">
            <T w="semibold" size={15} color={colors.inkSoft}>{t('Not now')}</T>
          </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(15,18,30,0.55)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  panel: { width: '100%', maxWidth: 380, maxHeight: '100%', backgroundColor: colors.card, borderRadius: radius.xl, overflow: 'hidden' },
  inside: { paddingHorizontal: space.lg, paddingTop: 28, paddingBottom: space.md, alignItems: 'center' },
  icon: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  center: { textAlign: 'center' },
  go: { alignSelf: 'stretch', minHeight: 52, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  skip: { alignSelf: 'stretch', minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
});
