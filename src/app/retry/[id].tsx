// Learning Loop second attempt: record up to 3 minutes aimed at one fix, then go back to the results,
// where the comparison shows. Nothing is saved if the person leaves or something fails.
import { useCallback } from 'react';
import { Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { grow } from '@/lib/recorderMeter';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Chip, Header, Screen, T, fmtTime } from '@/components/ui';
import { Analyzing } from '@/components/Analyzing';
import { FocusSummary, retryFocusFor } from '@/components/LearningLoop';
import { useStore } from '@/lib/store';
import { RETRY_MAX_SEC, useRetry } from '@/lib/useRetry';
import { colors, shadow, gradients } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { ltr } from '@/lib/i18n';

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

  const { recording, seconds, level, step, problem, start, stop, retryUpload, target } = useRetry(s, focus, backToResults);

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

  const leave = () => {
    if (recording) stop(true);
    backToResults();
  };

  return (
    <Screen>
      <Header title={t('Practice this fix')} onBack={leave} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false} scrollEnabled={!recording}>
        <Card>
          <FocusSummary focus={focus} s={s} target={target} />
        </Card>

        <View style={styles.micArea}>
          <Animated.View style={[styles.halo, { transform: [{ scale: recording ? grow(level, 0.32) : 1 }], opacity: recording ? 1 : 0 }]} />
          <Pressable
            onPress={() => (recording ? stop() : start())}
            accessibilityRole="button"
            accessibilityLabel={t(recording ? 'Stop recording' : 'Start recording')}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
          >
            <LinearGradient colors={recording ? gradients.recording : gradients.mic} style={styles.mic}>
              <Ionicons name={recording ? 'stop' : 'mic'} size={recording ? 44 : 54} color={colors.white} />
            </LinearGradient>
          </Pressable>
          <T w="bold" size={30} style={{ marginTop: 20, fontVariant: ['tabular-nums'] }}>
            {ltr(`${fmtTime(recording ? seconds : 0)} / ${fmtTime(RETRY_MAX_SEC)}`)}
          </T>
          <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>
            {t(recording ? 'Listening... tap to finish' : 'Tap the mic and say it again')}
          </T>
          {recording ? (
            <Pressable onPress={() => stop(true)} style={{ marginTop: 14, padding: 8 }} accessibilityRole="button">
              <T w="semibold" size={14} color={colors.inkFaint}>{t('Cancel')}</T>
            </Pressable>
          ) : null}
        </View>

        {problem ? (
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="information-circle" size={22} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>{t(problem.message)}</T>
            </View>
            {problem.uri || (problem.permission && Platform.OS !== 'web') ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                {problem.uri ? <Chip label={t('Try again')} icon="refresh" onPress={retryUpload} /> : null}
                {problem.permission && Platform.OS !== 'web' ? <Chip label={t('Open settings')} icon="settings" onPress={() => Linking.openSettings()} /> : null}
              </View>
            ) : null}
          </Card>
        ) : null}

        <View style={styles.privacy}>
          <Ionicons name="lock-closed" size={14} color={colors.inkFaint} />
          <T size={12} color={colors.inkFaint} style={{ flex: 1 }}>{t('Your second attempt is saved with this session. It does not add a new session to your history.')}</T>
        </View>
      </ScrollView>
      {step ? <Analyzing step={step} target={target} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  micArea: { alignItems: 'center', paddingVertical: 30 },
  halo: { position: 'absolute', top: 10, width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(236,45,94,0.14)' },
  mic: { width: 140, height: 140, borderRadius: 70, alignItems: 'center', justifyContent: 'center', ...shadow },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 18, paddingHorizontal: 4 },
});
