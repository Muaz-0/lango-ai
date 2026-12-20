import { SyncAgent } from '@/lib/account';
import { useEffect, useState } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import * as Font from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold, Poppins_800ExtraBold } from '@expo-google-fonts/poppins';
import { Cairo_400Regular, Cairo_500Medium, Cairo_600SemiBold, Cairo_700Bold, Cairo_800ExtraBold } from '@expo-google-fonts/cairo';
import { StoreProvider, useStore } from '@/lib/store';
import { hasArabic } from '@/lib/i18n';
import { setVoiceRate } from '@/lib/voice';
import { colors } from '@/lib/theme';
import { WebShell } from '@/components/WebShell';
import { RecordingBar, RECORDING_BAR_SPACE } from '@/components/RecordingBar';
import { useActiveRecording } from '@/lib/activeRecording';
import { Loading } from '@/components/Loading';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Direction is chosen inside the app (see LangRoot). Tell the phone not to mirror the app by itself.
if (Platform.OS !== 'web') {
  try {
    I18nManager.allowRTL(false);
  } catch {}
}

const CAIRO = { Cairo_400Regular, Cairo_500Medium, Cairo_600SemiBold, Cairo_700Bold, Cairo_800ExtraBold };
// Phones load the Arabic font up front (it ships inside the app). The web loads it only for Arabic visitors.
const FONTS = { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold, Poppins_800ExtraBold, ...(Platform.OS === 'web' ? {} : CAIRO) };

/** Lays the app out right to left for Arabic, the same way on phones and on the web. */
function LangRoot({ children }: { children: React.ReactNode }) {
  const { lang, profile, sessions } = useStore();
  const recording = useActiveRecording();
  // Arabic practice, or an Arabic name, needs the Arabic font even when the app is in English.
  const needsArabic = lang === 'ar' || profile?.target === 'ar' || hasArabic(profile?.name || '') || sessions.some((s) => s.target === 'ar');
  const slow = profile?.slowVoice === true;
  useEffect(() => { setVoiceRate(slow ? 0.8 : 1); }, [slow]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    if (needsArabic) Font.loadAsync(CAIRO).catch(() => {});
  }, [lang, needsArabic]);
  return (
    <View style={{ flex: 1, direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
      {/* While a take is running the app moves down, so the bar covers no part of the screen. */}
      <View style={{ flex: 1, paddingTop: recording ? RECORDING_BAR_SPACE : 0 }}>{children}</View>
      {/* Drawn last, so a running take always has a visible stop button on top of the screen. */}
      <RecordingBar />
    </View>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts(FONTS);

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);

  // On the web, never hold the screen for fonts: after a short wait the app shows with system fonts
  // and Poppins swaps in when it arrives.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const t = setTimeout(() => setWaited(true), 1200);
    return () => clearTimeout(t);
  }, []);

  if (!loaded && !error && !waited) {
    return Platform.OS === 'web' ? <SafeAreaProvider><StoreProvider><WebShell><Loading /></WebShell></StoreProvider></SafeAreaProvider> : null;
  }

  const app = (
    <>
      <StatusBar style="dark" />
      <LangRoot>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
        <Stack.Screen name="demo" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="write" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="feedback" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      </LangRoot>
    </>
  );

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <SyncAgent />
        <WebShell>{app}</WebShell>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
