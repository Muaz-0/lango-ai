import { Alert, Platform } from 'react-native';
import type { Profile } from './types';
import { tr } from './i18n';

export const PRIVACY_URL = 'https://lango-ai-alpha.vercel.app/privacy';

const TITLE = 'Before Lango coaches you';
const MESSAGE =
  'To create your feedback, Lango sends your recording or text over a secure connection to Groq, Nebius and Shelled AI, the AI services that power the coach. ' +
  'Lango does not keep it on its servers, and your history stays on this device. You can read the full privacy policy in Profile.';

// When the list of AI services changes, people who agreed before are asked again. Nebius was added on this date.
const NOTICE_CHANGED = Date.UTC(2026, 11, 18);

/** True when the person already agreed to the current notice, so nothing has to be asked. */
export const hasAiConsent = (profile: Profile | null): boolean => !!profile?.aiConsent && profile.aiConsent >= NOTICE_CHANGED;

/** Asks once for permission to send the person's voice or text to the AI services. Resolves true when allowed. */
export async function ensureAiConsent(profile: Profile | null, patchProfile: (patch: Partial<Profile>) => void): Promise<boolean> {
  if (hasAiConsent(profile)) return true;
  const ok = await ask();
  if (ok && profile) patchProfile({ aiConsent: Date.now() });
  return ok;
}

// On the web the question is asked by <ConsentHost /> inside the page, not by the browser's confirm(): many browsers
// (in-app browsers, automated ones, or after "block dialogs from this page") answer confirm() with "no" without showing
// it, and then the button the learner pressed seemed to do nothing.
type Pending = (ok: boolean) => void;
let pending: Pending | null = null;
let hosts = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
export const consentText = { title: TITLE, message: MESSAGE };
export const consentQuestion = {
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  open: () => pending !== null,
  answer(ok: boolean) { const p = pending; pending = null; notify(); p?.(ok); },
  mount() { hosts++; return () => { hosts--; if (!hosts) consentQuestion.answer(false); }; },
};

function ask(): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (hosts > 0) {
      pending?.(false);
      return new Promise((resolve) => { pending = resolve; notify(); });
    }
    return Promise.resolve(typeof window !== 'undefined' ? window.confirm(`${tr(TITLE)}\n\n${tr(MESSAGE)}`) : false);
  }
  return new Promise((resolve) =>
    Alert.alert(tr(TITLE), tr(MESSAGE), [
      { text: tr('Not now'), style: 'cancel', onPress: () => resolve(false) },
      { text: tr('I agree'), onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}
