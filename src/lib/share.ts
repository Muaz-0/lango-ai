import { Platform } from 'react-native';
import { API_BASE } from './api';
import { tr } from './i18n';

export function shareUrl(): string {
  const env = (process.env.EXPO_PUBLIC_APP_URL || '').replace(/\/$/, '');
  if (env) return env;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && !/localhost|127\.0\.0\.1/.test(window.location.host)) return window.location.origin;
  return API_BASE;
}

/** The one minute video tour (public/tour.html). */
export function tourUrl(): string {
  return `${shareUrl()}/tour.html`;
}

/** Cross platform yes/no confirm (Alert does not show on web). */
/** Yes or no question. Pass English text; it is shown in the app language. */
export async function confirm(title: string, message: string, ok = 'Delete'): Promise<boolean> {
  title = tr(title);
  message = tr(message);
  ok = tr(ok);
  if (Platform.OS === 'web') return typeof window !== 'undefined' ? window.confirm(`${title}\n\n${message}`) : false;
  const { Alert } = await import('react-native');
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: tr('Cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

/** Opens the share sheet. Desktop browsers without one get the text copied instead. */
export async function shareText(message: string) {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !(navigator as any).share) {
    try {
      await navigator.clipboard.writeText(message);
      window.alert(tr('Copied to your clipboard. Paste it anywhere to share.'));
    } catch {}
    return;
  }
  const { Share } = await import('react-native');
  try { await Share.share({ message }); } catch {}
}
