// Learning Loop second attempt: record for as long as needed, aimed at one better word or one filler, then go
// back to the results, where the comparison shows. Nothing is saved if the person leaves or something fails.
import { useCallback, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Chip, Header, Screen, T, fmtTime } from '@/components/ui';
import { Analyzing } from '@/components/Analyzing';
import { FocusSummary, retryFocusFor } from '@/components/LearningLoop';
import { useStore } from '@/lib/store';
import { useRetry } from '@/lib/useRetry';
import { LONG_WARN_SEC } from '@/lib/recordingLimit';
import { colors, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { ltr } from '@/lib/i18n';
import { grow } from '@/lib/recorderMeter';

export default function RetryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { sessions } = useStore();
  const { t } = useT();
  const s = sessions.find((x) => x.id === id);
  const focus = retryFocusFor(s);

  // Back to the same results screen, without stacking a second copy of it.
  const backToResults = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/session/[id]', params: { id: String(id) } });
  }, [router, id]);

  const r = useRetry(s, focus, backToResults);
  const [arming, setArming] = useState(false);

  if (!s || !focus) {
    return (
      <Screen>
        <Header title={t('Practice this fix')} onBack={backToResults} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17} style={{ textAlign: 'center' }}>{t(s ? 'There is no fix to practice in this session.' : 'This session is no longer here')}</T>
          <Button label={t('Back')} onPress={backToResults} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  // From the mic tap until the take is over, the original audio is locked, so it can never play
  // into the microphone while the browser or phone is still opening it.
  const startTake = async () => {
    setArming(true);
    try {
      await r.start();
    } finally {
      setArming(false);
    }
  };

  const leave = () => {
    if (r.recording) r.stop(true);
    backToResults();
  };

  return (
    <Screen>
      <Header title={t('Practice this fix')} onBack={leave} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false} scrollEnabled={!r.recording}>
        <Card>
          <FocusSummary focus={focus} s={s} target={r.target} listen locked={arming || r.recording || !!r.step} />
        </Card>

        <View style={styles.micArea}>
          <Animated.View style={[styles.halo, { transform: [{ scale: r.recording ? grow(r.level, 0.32) : 1 }], opacity: r.recording ? 1 : 0 }]} />
          <Pressable
            onPress={() => (r.recording ? r.stop() : startTake())}
            accessibilityRole="button"
            accessibilityLabel={t(r.recording ? 'Stop recording' : 'Start recording')}
            disabled={r.starting || r.stopping}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
          >
            {/* The same mic as the Practice screen. */}
            <LinearGradient colors={r.recording || r.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
              {r.starting || r.stopping ? <ActivityIndicator size="large" color={colors.white} /> : <Ionicons name={r.recording ? 'stop' : 'mic'} size={r.recording ? 44 : 54} color={colors.white} />}
            </LinearGradient>
          </Pressable>
          <T w="bold" size={30} style={{ marginTop: 20, fontVariant: ['tabular-nums'] }}>
            {ltr(fmtTime(r.recording ? r.seconds : 0))}
          </T>
          <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>
            {r.stopping ? t('Saving…') : r.starting ? t('Starting…') : t(r.recording ? (r.seconds >= LONG_WARN_SEC ? 'Less than a minute left. This recording will finish by itself.' : 'Listening... tap to finish') : 'Tap the mic and say it again')}
          </T>
          {r.recording ? (
            <Pressable onPress={() => r.stop(true)} style={{ marginTop: 14, padding: 8 }} accessibilityRole="button">
              <T w="semibold" size={14} color={colors.inkFaint}>{t('Cancel')}</T>
            </Pressable>
          ) : null}
        </View>

        {r.error ? (
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="information-circle" size={22} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>{r.error}</T>
            </View>
            {r.canRetryUpload || (r.denied && Platform.OS !== 'web') ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                {r.canRetryUpload ? <Chip label={t('Try again')} icon="refresh" onPress={r.retryUpload} /> : null}
                {r.denied && Platform.OS !== 'web' ? <Chip label={t('Open settings')} icon="settings" onPress={() => Linking.openSettings()} /> : null}
              </View>
            ) : null}
          </Card>
        ) : null}

        <View style={styles.privacy}>
          <Ionicons name="lock-closed" size={14} color={colors.inkFaint} />
          <T size={12} color={colors.inkFaint} style={{ flex: 1 }}>{t('Your second attempt is saved with this session. It does not add a new session to your history.')}</T>
        </View>
      </ScrollView>
      {r.step ? <Analyzing step={r.step} target={r.target} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  micArea: { alignItems: 'center', paddingVertical: 30 },
  halo: { position: 'absolute', top: 10, width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(236,45,94,0.14)' },
  mic: { width: 140, height: 140, borderRadius: 70, alignItems: 'center', justifyContent: 'center', ...shadow },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 18, paddingHorizontal: 4 },
});
