import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule, useEvent } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from '@/components/ui';
import { shareUrl, tourUrl } from '@/lib/share';
import { TOUR_CAPTIONS, captionAt } from '@/lib/tourCaptions';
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

/** The one minute tour in a popup: play or pause, captions in the app language, and Skip in the corner. */
export function TourPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // A phone held sideways has very little height: it gets the wide video, a smaller frame and no
  // second button, and the dialog can be scrolled, so Skip and Play are always within reach.
  const short = height < 480;
  // Phones get the tall version of the video, wider screens (and phones on their side) the wide one.
  const tall = width < 700 && !short;
  const ratio = tall ? 9 / 16 : 16 / 9;
  let w = tall ? Math.min(width - 32, 440) : Math.min(width - 64, 960);
  let h = w / ratio;
  // Leave clear space above and below, so the dialog never runs into the page or the notch.
  // The video is never given less than 120 px of height, whatever the screen.
  const room = Math.max(120, Math.min(height - insets.top - insets.bottom - (short ? 200 : 358), height * 0.6));
  if (h > room) { h = room; w = h * ratio; }
  // On a short phone the tall video gets narrow; the card keeps a readable width around it.
  const cardW = Math.max(w + 24, Math.min(width - 32, 360));
  // Narrow cards (320 px phones) get tighter buttons so long words in other languages still fit.
  const compact = cardW < 330;
  const pad = short ? 8 : 20;
  const base = shareUrl();
  const file = tall ? 'lango-intro-vertical' : 'lango-intro';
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
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: shown }]} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.frame, { paddingTop: insets.top + pad, paddingBottom: insets.bottom + pad }]} bounces={false} showsVerticalScrollIndicator={false}>
        <Animated.View style={[styles.card, { width: cardW, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]} accessibilityViewIsModal>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={compact ? 15 : 17} numberOfLines={compact ? 3 : 2}>{t('Lango AI in one minute')}</T>
              {height >= 640 ? <T size={12} color={colors.inkSoft} numberOfLines={2}>{t('How Lango turns your conversations into lessons')}</T> : null}
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Skip')}>
              <T w="semibold" size={14}>{t('Skip')}</T>
              <Ionicons name="close" size={18} color={colors.ink} />
            </Pressable>
          </View>
          {visible ? <VideoArea uri={`${base}/${file}.mp4`} poster={`${base}/${file}.jpg`} w={w} h={h} wide={cardW - 24} short={short} compact={compact} /> : null}
          {short ? null : (
            <Pressable onPress={onClose} style={styles.start} accessibilityRole="button">
              <T w="semibold" size={15} color={colors.white}>{t('Start using Lango')}</T>
            </Pressable>
          )}
        </Animated.View>
      </ScrollView>
    </Modal>
  );
}

type AreaProps = { uri: string; poster: string; w: number; h: number; wide: number; short: boolean; compact: boolean };

function PlayerArea({ uri, poster, w, h, wide, short, compact }: AreaProps) {
  const { t } = useT();
  const { useVideoPlayer, VideoView } = video()!;
  // The player starts empty: the video (several MB) is only fetched once Play is tapped, so opening the
  // popup on first launch never competes with the app itself for a phone's data and processor.
  const player = useVideoPlayer(null, (p) => { p.loop = false; });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Captions: the line being spoken, in the app language. The time is read four times a second, only
  // while the video plays, and the page only redraws when the line changes (about twelve times in the
  // whole video). The timer is ours, so it stops with a pause and when the popup closes. (The player's
  // own time events keep a timer running in the browser after the popup is gone.)
  const [cue, setCue] = useState(-1);
  const [captions, setCaptions] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => setCue(captionAt(player.currentTime)), 250);
    return () => clearInterval(id);
  }, [isPlaying, player]);
  useEffect(() => {
    const end = player.addListener('playToEnd', () => { setEnded(true); setCue(-1); });
    // No connection: say so, and let Play fetch the video again.
    const state = player.addListener('statusChange', (e) => {
      if (e.status !== 'error') return;
      setFailed(true);
      setLoaded(false);
      setStarted(false);
      setCue(-1);
    });
    return () => { end.remove(); state.remove(); };
  }, [player]);

  const toggle = () => {
    tap();
    if (isPlaying) return player.pause();
    setFailed(false);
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
    <View style={{ alignItems: 'center' }}>
      <Pressable onPress={toggle} style={[styles.video, { width: w, height: h }]} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
        {loaded ? <VideoView player={player} style={{ width: w, height: h }} contentFit="contain" nativeControls={false} pointerEvents="none" /> : null}
        {!started ? <Image source={{ uri: poster }} style={[StyleSheet.absoluteFill, { width: w, height: h }]} resizeMode="contain" /> : null}
        {!isPlaying ? (
          <View style={styles.bigPlay} pointerEvents="none">
            {started && status === 'loading' ? <ActivityIndicator color={colors.white} size="large" /> : <Ionicons name={ended ? 'refresh' : 'play'} size={40} color={colors.white} style={ended ? null : { marginStart: 4 }} />}
          </View>
        ) : null}
      </Pressable>
      {captions ? (
        <View style={[styles.caption, { width: wide }, short && { height: 44, paddingTop: 2 }]} accessibilityLiveRegion="polite">
          <T size={13} color={cue >= 0 && started ? colors.ink : colors.inkFaint} numberOfLines={short ? 2 : 4} style={{ textAlign: 'center', lineHeight: 18 }}>
            {failed ? t('The video could not load. Check your connection and tap Play again.') : cue >= 0 && started ? t(TOUR_CAPTIONS[cue].body) : started ? '' : t('Captions are on, in your language.')}
          </T>
        </View>
      ) : null}
      <View style={[styles.controls, compact && { gap: 6 }]}>
        <Pressable onPress={toggle} style={[styles.ctrlBtn, compact && styles.tight]} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
          <Ionicons name={isPlaying ? 'pause' : ended ? 'refresh' : 'play'} size={18} color={colors.brand} />
          <T w="semibold" size={14} color={colors.brand} numberOfLines={1} style={{ flexShrink: 1 }}>{t(isPlaying ? 'Pause' : ended ? 'Watch again' : 'Play')}</T>
        </Pressable>
        <Pressable onPress={() => { tap(); player.pause(); player.seekBy(-player.currentTime); setStarted(false); setEnded(false); setCue(-1); }} style={[styles.ctrlBtn, compact && styles.tight]} accessibilityRole="button" accessibilityLabel={t('Stop')}>
          <Ionicons name="stop" size={16} color={colors.inkSoft} />
          {compact ? null : <T w="semibold" size={14} color={colors.inkSoft}>{t('Stop')}</T>}
        </Pressable>
        <Pressable onPress={() => { tap(); setCaptions((on) => !on); }} style={[styles.ctrlBtn, styles.ccBtn, captions && { backgroundColor: colors.brandSoft }]} accessibilityRole="switch" accessibilityState={{ checked: captions }} accessibilityLabel={t('Captions')}>
          <Ionicons name="logo-closed-captioning" size={20} color={captions ? colors.brand : colors.inkSoft} />
        </Pressable>
      </View>
    </View>
  );
}

/** Older app builds have no video player: show the cover and play the tour in the browser. */
function FallbackArea({ poster, w, h }: AreaProps) {
  const { t } = useT();
  return (
    <Pressable onPress={() => Linking.openURL(tourUrl())} style={[styles.video, { width: w, height: h, alignSelf: 'center' }]} accessibilityRole="link" accessibilityLabel={t('Play')}>
      <Image source={{ uri: poster }} style={{ width: w, height: h }} resizeMode="contain" />
      <View style={styles.bigPlay} pointerEvents="none"><Ionicons name="play" size={40} color={colors.white} style={{ marginStart: 4 }} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  backdrop: { backgroundColor: 'rgba(20,22,40,0.78)' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 12, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 10 },
  close: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.bg },
  video: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#F6F6F9', alignItems: 'center', justifyContent: 'center' },
  bigPlay: { position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(236,45,94,0.92)', alignItems: 'center', justifyContent: 'center', ...shadow },
  // Room for four lines, so the buttons below never move while the captions change.
  caption: { height: 80, paddingHorizontal: 4, paddingTop: 6, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 6, alignSelf: 'stretch' },
  ctrlBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16, minHeight: 44, minWidth: 44, borderRadius: 22, backgroundColor: colors.bg, flexShrink: 1 },
  tight: { paddingHorizontal: 12 },
  ccBtn: { paddingHorizontal: 12, flexShrink: 0 },
  start: { marginTop: 10, height: 48, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
