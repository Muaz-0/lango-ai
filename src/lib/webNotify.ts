// Notifications from the browser, for the web version: shown only while Lango is open in a tab, and only
// after the learner turned a reminder on and allowed them. A closed page cannot notify, and the app says so.
import { Platform } from 'react-native';

export type WebPermission = 'granted' | 'denied' | 'default' | 'unsupported';

const api = () => (Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window ? window.Notification : null);

/** Where permission stands now. Asks nothing. */
export const webNotify = (): WebPermission => api()?.permission ?? 'unsupported';

/** Asks the browser, from the tap that turned the reminder on. */
export async function askWebNotify(): Promise<WebPermission> {
  const N = api();
  if (!N) return 'unsupported';
  if (N.permission !== 'default') return N.permission;
  try { return await N.requestPermission(); } catch { return 'unsupported'; }
}

/** Shows one notification. Tapping it brings the Lango tab forward and runs `onOpen`. False when it could not be shown. */
export function showWebNotify(title: string, body: string, tag: string, onOpen: () => void): boolean {
  const N = api();
  if (!N || N.permission !== 'granted') return false;
  try {
    const n = new N(title, { body, tag, icon: '/icon-192.png' });
    n.onclick = () => { try { window.focus(); } catch {} n.close(); onOpen(); };
    return true;
  } catch {
    // Some phone browsers only allow notifications from a service worker.
    return false;
  }
}
