import React, { useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Logo, T } from './ui';
import { colors } from '@/lib/theme';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';

const ANDROID_URL = 'https://expo.dev/accounts/muaz-0/projects/lango-ai/builds/dd266a3c-b508-4aaf-b97f-3ce518ba6023';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'mic', text: 'Talk naturally, like in a real conversation' },
  { icon: 'sparkles', text: 'Instant coaching on grammar, fillers and pronunciation' },
  { icon: 'trending-up', text: 'Daily scores and streaks that show your progress' },
];

function StatusBarMock() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  const label = time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  return (
    <View style={styles.status}>
      <T w="semibold" size={14} style={{ width: 70 }}>{label}</T>
      <View style={styles.island} />
      <View style={{ width: 70, flexDirection: 'row', justifyContent: 'flex-end', gap: 5 }}>
        <Ionicons name="cellular" size={14} color={colors.ink} />
        <Ionicons name="wifi" size={14} color={colors.ink} />
        <Ionicons name="battery-full" size={16} color={colors.ink} />
      </View>
    </View>
  );
}

/**
 * On phones the app fills the screen. On laptops it is shown inside a phone frame
 * next to a short pitch, a QR code and the Android download, so anyone can try it
 * straight from the link without installing anything.
 */
export function WebShell({ children }: { children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web') return <>{children}</>;

  if (width < 900 || height < 560) {
    return (
      <View style={{ flex: 1, backgroundColor: '#E9E9F0', alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 480, backgroundColor: colors.bg, overflow: 'hidden' }}>{children}</View>
      </View>
    );
  }

  const screenH = Math.min(800, height - 72);
  const screenW = Math.round(screenH * 0.47);

  return (
    <LinearGradient colors={['#F4477A', colors.brand, '#B8327A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.stage}>
      <View style={styles.pitch}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Logo size={58} />
          <View>
            <T w="bold" size={34} color={colors.white} style={{ lineHeight: 40 }}>Lango AI</T>
            <T size={15} color="rgba(255,255,255,0.9)">Speak smarter. Learn faster.</T>
          </View>
        </View>
        <T w="bold" size={36} color={colors.white} style={{ marginTop: 34, lineHeight: 46 }}>
          Turn daily conversations into fluency.
        </T>
        <View style={{ marginTop: 22, gap: 12 }}>
          {POINTS.map((p) => (
            <View key={p.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={styles.dot}><Ionicons name={p.icon} size={17} color={colors.white} /></View>
              <T size={16} color={colors.white} style={{ flex: 1 }}>{p.text}</T>
            </View>
          ))}
        </View>

        <View style={styles.tryRow}>
          <View style={styles.qrBox}>
            <Image source={{ uri: '/qr.png' }} style={{ width: 112, height: 112 }} accessibilityLabel="QR code to open Lango AI on your phone" />
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            <T w="semibold" size={16} color={colors.white}>Try it right here, or scan to open on your phone.</T>
            <Pressable onPress={() => { try { router.push('/demo'); } catch {} }} style={({ hovered }: any) => [styles.demo, hovered && { backgroundColor: '#FFE3EB' }]} accessibilityRole="button" accessibilityLabel="See a sample analysis now">
              <Ionicons name="play-circle" size={18} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>See a sample analysis now</T>
            </Pressable>
            <T size={13} color="rgba(255,255,255,0.85)">No signup and nothing to install. On a phone, use Add to Home Screen to keep it like an app.</T>
            <Pressable onPress={() => Linking.openURL(ANDROID_URL)} style={({ hovered }: any) => [styles.android, hovered && { backgroundColor: '#fff' }]} accessibilityRole="link">
              <Ionicons name="logo-android" size={18} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>Android app (APK)</T>
            </Pressable>
          </View>
        </View>

        {TEXT_NUMBER ? (
          <Pressable onPress={() => openTextCoach()} style={({ hovered }: any) => [styles.imsg, hovered && { backgroundColor: 'rgba(255,255,255,0.22)' }]} accessibilityRole="link">
            <View style={styles.imsgIcon}><Ionicons name="chatbubble-ellipses" size={18} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T size={13} color="rgba(255,255,255,0.85)">No app needed. Send a voice note (iPhone) or a text to</T>
              <T w="bold" size={19} color={colors.white} style={{ lineHeight: 26 }}>{prettyNumber()}</T>
              <T size={13} color="rgba(255,255,255,0.85)">Lango replies in iMessage with your score, fixes and a better way to say it.</T>
            </View>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.phone, { width: screenW + 24, height: screenH + 24 }]}>
        <View style={[styles.screen, { width: screenW, height: screenH }]}>
          <StatusBarMock />
          <View style={{ flex: 1 }}>{children}</View>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 72, paddingHorizontal: 40 },
  pitch: { maxWidth: 470, flexShrink: 1 },
  dot: { width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  tryRow: { flexDirection: 'row', gap: 18, alignItems: 'center', marginTop: 34, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 22, padding: 16 },
  qrBox: { backgroundColor: colors.white, borderRadius: 14, padding: 6 },
  demo: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: colors.white, paddingHorizontal: 14, height: 40, borderRadius: 12 },
  android: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 14, height: 38, borderRadius: 12 },
  imsg: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 22, padding: 16 },
  imsgIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#34C759', alignItems: 'center', justifyContent: 'center' },
  phone: { backgroundColor: '#111318', borderRadius: 56, padding: 12, boxShadow: '0 30px 80px rgba(40,10,30,0.45)' } as any,
  screen: { borderRadius: 44, overflow: 'hidden', backgroundColor: colors.bg },
  status: { height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 26, backgroundColor: colors.bg },
  island: { width: 104, height: 28, borderRadius: 14, backgroundColor: '#000' },
});
