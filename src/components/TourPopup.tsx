import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Linking, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule, useEvent } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from '@/components/ui';
import { shareUrl, tourUrl } from '@/lib/share';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { flushSync } from '@/lib/flushSync';

const SEEN_KEY = 'lango:tourSeen';

/** True the first time Lango opens on this device; remembers that it asked. */
export async function firstTourDue(): Promise<boolean> {
  try {
    if (await AsyncStorage.getItem(SEEN_KEY)) return false;
    await AsyncStorage.setItem(SEEN_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

type VideoModule = typeof import('expo-video');
let videoModule: VideoModule | null | undefined;
/** The video player, or null on app builds made before it was added. */
function video(): VideoModule | null {
  if (videoModule !== undefined) return videoModule;
  try {
    const ok = Platform.OS === 'web' || !!requireOptionalNativeModule('ExpoVideo');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    videoModule = ok ? (require('expo-video') as VideoModule) : null;
  } catch {
    videoModule = null;
  }
  return videoModule;
}

/** The one minute tour in a popup: play or pause, and a close button in the corner. */
export function TourPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Phones get the tall version of the video, wider screens the wide one.
  const tall = width < 700;
  const ratio = tall ? 9 / 16 : 16 / 9;
  let w = tall ? Math.min(width - 32, 440) : Math.min(width - 64, 960);
  let h = w / ratio;
  // Leave clear space above and below, so the dialog never runs into the page or the notch.
  const room = Math.min(height - insets.top - insets.bottom - 250, height * 0.62);
  if (h > room) { h = room; w = h * ratio; }
  const base = shareUrl();
  const file = tall ? 'lango-demo-vertical' : 'lango-demo';
  const VideoArea = video() ? PlayerArea : FallbackArea;
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [visible, shown]);

  return (
    // Only the backdrop fades. The card is solid from its first frame, so the page behind never
    // shows through it while it opens.
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.frame, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: shown }]} />
        <Animated.View style={[styles.card, { width: w + 24, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]} accessibilityViewIsModal>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={18}>{t('Lango AI in one minute')}</T>
              <T size={13} color={colors.inkSoft}>{t('A quick look at everything you can do')}</T>
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Close')}>
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>
          {visible ? <VideoArea uri={`${base}/${file}.mp4`} poster={`${base}/${file}.jpg`} w={w} h={h} /> : null}
          <Pressable onPress={onClose} style={styles.start} accessibilityRole="button">
            <T w="semibold" size={15} color={colors.white}>{t('Start using Lango')}</T>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

function PlayerArea({ uri, poster, w, h }: { uri: string; poster: string; w: number; h: number }) {
  const { t } = useT();
  const { useVideoPlayer, VideoView } = video()!;
  // The player starts empty: the video (several MB) is only fetched once Play is tapped, so opening the
  // popup on first launch never competes with the app itself for a phone's data and processor.
  const player = useVideoPlayer(null, (p) => { p.loop = false; });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [started, setStarted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => setEnded(true));
    return () => sub.remove();
  }, [player]);

  const toggle = () => {
    tap();
    if (isPlaying) return player.pause();
    if (!loaded) {
      // Point the player at the video, put the video view on the page, then start it, all inside the
      // tap: browsers only allow a video with sound to start from the tap itself.
      if (Platform.OS === 'web') {
        player.replace({ uri });
        flushSync(() => { setLoaded(true); setStarted(true); });
        player.play();
      } else {
        setLoaded(true);
        setStarted(true);
        player.replaceAsync({ uri }).then(() => player.play()).catch(() => {});
      }
      return;
    }
    setStarted(true);
    if (ended) { setEnded(false); player.replay(); return player.play(); }
    player.play();
  };

  return (
    <View>
      <Pressable onPress={toggle} style={[styles.video, { width: w, height: h }]} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
        {loaded ? <VideoView player={player} style={{ width: w, height: h }} contentFit="contain" nativeControls={false} pointerEvents="none" /> : null}
        {!started ? <Image source={{ uri: poster }} style={[StyleSheet.absoluteFill, { width: w, height: h }]} resizeMode="contain" /> : null}
        {!isPlaying ? (
          <View style={styles.bigPlay} pointerEvents="none">
            {started && status === 'loading' ? <ActivityIndicator color={colors.white} size="large" /> : <Ionicons name={ended ? 'refresh' : 'play'} size={40} color={colors.white} style={ended ? null : { marginStart: 4 }} />}
          </View>
        ) : null}
      </Pressable>
      <View style={styles.controls}>
        <Pressable onPress={toggle} style={styles.ctrlBtn} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
          <Ionicons name={isPlaying ? 'pause' : ended ? 'refresh' : 'play'} size={18} color={colors.brand} />
          <T w="semibold" size={14} color={colors.brand}>{t(isPlaying ? 'Pause' : ended ? 'Watch again' : 'Play')}</T>
        </Pressable>
        <Pressable onPress={() => { tap(); player.pause(); player.seekBy(-player.currentTime); setStarted(false); setEnded(false); }} style={styles.ctrlBtn} accessibilityRole="button" accessibilityLabel={t('Stop')}>
          <Ionicons name="stop" size={16} color={colors.inkSoft} />
          <T w="semibold" size={14} color={colors.inkSoft}>{t('Stop')}</T>
        </Pressable>
      </View>
    </View>
  );
}

/** Older app builds have no video player: show the cover and play the tour in the browser. */
function FallbackArea({ poster, w, h }: { uri: string; poster: string; w: number; h: number }) {
  const { t } = useT();
  return (
    <Pressable onPress={() => Linking.openURL(tourUrl())} style={[styles.video, { width: w, height: h }]} accessibilityRole="link" accessibilityLabel={t('Play')}>
      <Image source={{ uri: poster }} style={{ width: w, height: h }} resizeMode="contain" />
      <View style={styles.bigPlay} pointerEvents="none"><Ionicons name="play" size={40} color={colors.white} style={{ marginStart: 4 }} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  backdrop: { backgroundColor: 'rgba(20,22,40,0.78)' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 12, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 10 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  video: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#F6F6F9', alignItems: 'center', justifyContent: 'center' },
  bigPlay: { position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(236,45,94,0.92)', alignItems: 'center', justifyContent: 'center', ...shadow },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 10 },
  ctrlBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, backgroundColor: colors.bg },
  start: { marginTop: 10, height: 48, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
