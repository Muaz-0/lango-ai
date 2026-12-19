import React, { useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Logo, T } from './ui';
import { LangSwitch } from './LangSwitch';
import { AppFrame } from './Frame';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { openTextCoach, prettyNumber, TEXT_NUMBER } from '@/lib/linq';

const ANDROID_URL = 'https://expo.dev/accounts/muaz-0/projects/lango-ai/builds/c6c0e880-ea44-4e34-8804-ff9c46c7ecfb';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'mic', text: 'Practice speaking English, Arabic, French, Spanish or German' },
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
  const { t, rtl } = useT();
  if (Platform.OS !== 'web') return <>{children}</>;

  if (width < 900 || height < 560) {
    return (
      <View style={{ flex: 1, backgroundColor: '#E9E9F0', alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 480, backgroundColor: colors.bg, overflow: 'hidden' }}>{children}</View>
      </View>
    );
  }

  const screenH = Math.min(800, height - 72);
  // Shorter laptop screens get a tighter pitch so nothing is cut off at the top or bottom.
  const compact = height < 860;
  const tiny = height < 730;
  const screenW = Math.round(screenH * 0.47);

  return (
    <LinearGradient colors={['#F4477A', colors.brand, '#B8327A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.stage}>
      <View style={[styles.pitch, { direction: rtl ? 'rtl' : 'ltr' }]}>
        <View style={{ alignItems: 'flex-start', marginBottom: compact ? 12 : 18 }}>
          <LangSwitch light />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Logo size={58} />
          <View>
            <T w="bold" size={34} color={colors.white} style={{ lineHeight: 40 }}>Lango AI</T>
            <T size={15} color="rgba(255,255,255,0.9)">{t('Speak smarter. Learn faster.')}</T>
          </View>
        </View>
        <T w="bold" size={compact ? 30 : 36} color={colors.white} style={{ marginTop: compact ? 16 : 26, lineHeight: compact ? 38 : 46 }}>
          {t('Turn daily conversations into fluency.')}
        </T>
        {tiny ? null : (
        <View style={{ marginTop: compact ? 14 : 22, gap: compact ? 8 : 12 }}>
          {POINTS.map((p) => (
            <View key={p.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={styles.dot}><Ionicons name={p.icon} size={17} color={colors.white} /></View>
              <T size={16} color={colors.white} style={{ flex: 1 }}>{t(p.text)}</T>
            </View>
          ))}
        </View>
        )}

        <View style={[styles.tryRow, compact ? { marginTop: 18 } : null]}>
          <View style={styles.qrBox}>
            <Image source={{ uri: '/qr.png' }} style={{ width: 112, height: 112 }} accessibilityLabel={t('QR code to open Lango AI on your phone')} />
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            <T w="semibold" size={16} color={colors.white}>{t('Try it right here, or scan to open on your phone.')}</T>
            <Pressable onPress={() => { try { router.push('/demo'); } catch {} }} style={({ hovered }: any) => [styles.demo, hovered && { backgroundColor: '#FFE3EB' }]} accessibilityRole="button" accessibilityLabel={t('See a sample analysis now')}>
              <Ionicons name="play-circle" size={18} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>{t('See a sample analysis now')}</T>
            </Pressable>
            <T size={13} color="rgba(255,255,255,0.85)">{t('No signup and nothing to install. On a phone, use Add to Home Screen to keep it like an app.')}</T>
            <Pressable onPress={() => Linking.openURL(ANDROID_URL)} style={({ hovered }: any) => [styles.android, hovered && { backgroundColor: '#fff' }]} accessibilityRole="link">
              <Ionicons name="logo-android" size={18} color={colors.brand} />
              <T w="semibold" size={14} color={colors.brand}>{t('Android app (APK)')}</T>
            </Pressable>
          </View>
        </View>

        {TEXT_NUMBER ? (
          <Pressable onPress={() => openTextCoach()} style={({ hovered }: any) => [styles.imsg, hovered && { backgroundColor: 'rgba(255,255,255,0.22)' }]} accessibilityRole="link">
            <View style={styles.imsgIcon}><Ionicons name="chatbubble-ellipses" size={18} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T size={13} color="rgba(255,255,255,0.85)">{t('No app needed. Send a voice note (iPhone) or a text to')}</T>
              <T w="bold" size={19} color={colors.white} style={{ lineHeight: 26 }} content>{prettyNumber()}</T>
              <T size={13} color="rgba(255,255,255,0.85)">{t('Lango replies in iMessage with your score, fixes and a better way to say it.')}</T>
            </View>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.phone, { width: screenW + 24, height: screenH + 24 }]}>
        <View style={[styles.screen, { width: screenW, height: screenH }]}>
          <StatusBarMock />
          <AppFrame width={screenW} height={screenH - 46}>{children}</AppFrame>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 72, paddingHorizontal: 40 },
  pitch: { maxWidth: 470, flexShrink: 1 },
  dot: { width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  tryRow: { flexDirection: 'row', gap: 18, alignItems: 'center', marginTop: 26, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 22, padding: 16 },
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
