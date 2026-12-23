// The question asked before anything is recorded or sent to the AI services. One flow, two separate steps,
// each with its own "I agree": the documents (Terms of Service and Privacy Policy), then recording and AI
// processing. Only the steps the person has not agreed to yet are shown, so someone who already allowed AI
// processing is asked for the documents alone. Voice recognition is never asked here (see VoiceScreen, the My voice page).
import { Alert, Platform } from 'react-native';
import type { Profile } from './types';
import { tr } from './i18n';
import { acceptStep, stepsNeeded, POLICY_VERSION, type ConsentStep } from './consentState';

export { POLICY_VERSION };
const SITE = 'https://lango-ai-alpha.vercel.app';
export const PRIVACY_URL = `${SITE}/privacy`;
export const TERMS_URL = `${SITE}/terms`;
/** Where a document opens from: on the web the copy served with this very build, so the text matches the version asked about. */
export function documentUrl(doc: 'terms' | 'privacy'): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/${doc}.html`;
  return doc === 'terms' ? TERMS_URL : PRIVACY_URL;
}

const TITLE = 'Before Lango coaches you';
/** The short form of each step, for the phone's own dialog when the in-page card cannot be shown. */
const SHORT: Record<ConsentStep, string> = {
  documents: 'Please read the Terms of Service and the Privacy Policy. Both are linked in Profile, under Privacy and voice. Tap I agree to accept them.',
  recording: 'Lango records only after you tap the microphone, and shows that it is recording until you stop. To create your feedback, your recording or text is sent over a secure connection to Groq, Nebius and Shelled AI. Recordings stay on this device, and the Lango server does not save your audio.',
};

/** True when nothing has to be asked: the documents are accepted and recording and AI processing are allowed. */
export const hasAiConsent = (profile: Profile | null): boolean => stepsNeeded(profile).length === 0;

type Patch = (patch: Partial<Profile>) => void;

/**
 * Asks for whatever is still missing before the person's voice or text is recorded or sent. Each step is stored
 * the moment it is agreed to, so agreeing to the documents and then stopping does not ask for them again.
 * Resolves true only when every step is agreed to.
 */
export async function ensureAiConsent(profile: Profile | null, patchProfile: Patch): Promise<boolean> {
  const steps = stepsNeeded(profile);
  if (!steps.length) return true;
  return ask(steps, (step) => { if (profile) patchProfile(acceptStep(step, Date.now())); });
}

// The question is asked by <ConsentHost /> inside the page, not by the browser's confirm(): many browsers
// (in-app browsers, automated ones, or after "block dialogs from this page") answer confirm() with "no" without showing
// it, and then the button the learner pressed seemed to do nothing. A card can also link to the documents.
type Pending = { steps: ConsentStep[]; at: number; shown: number; accept: (step: ConsentStep) => void; resolve: (ok: boolean) => void };
const STEP_GUARD_MS = 400;
let pending: Pending | null = null;
let hosts = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
export const consentText = { title: TITLE };
export type ConsentView = { step: ConsentStep; index: number; total: number } | null;
let view: ConsentView = null;
const show = () => { view = pending ? { step: pending.steps[pending.at], index: pending.at, total: pending.steps.length } : null; notify(); };
export const consentQuestion = {
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  /** The step on screen, or null. The same object until something changes. */
  view: () => view,
  /** "I agree" on the step that is showing: it is stored, then the next step shows or the question ends. */
  agree() {
    const p = pending;
    // A double tap on the first step must not also agree to the second, which has not been read yet.
    if (!p || Date.now() - p.shown < STEP_GUARD_MS) return;
    p.accept(p.steps[p.at]);
    if (p.at + 1 < p.steps.length) { p.at++; p.shown = Date.now(); show(); return; }
    pending = null; show(); p.resolve(true);
  },
  /** "Not now": nothing more is stored and nothing is recorded or sent. */
  refuse() { const p = pending; pending = null; show(); p?.resolve(false); },
  mount() { hosts++; return () => { hosts--; if (!hosts) consentQuestion.refuse(); }; },
};

function ask(steps: ConsentStep[], accept: (step: ConsentStep) => void): Promise<boolean> {
  if (hosts > 0) {
    pending?.resolve(false);
    return new Promise((resolve) => { pending = { steps, at: 0, shown: 0, accept, resolve }; show(); });
  }
  // No card on screen to ask with (it lives in the root layout, so this is not expected).
  return alerts(steps, accept);
}

async function alerts(steps: ConsentStep[], accept: (step: ConsentStep) => void): Promise<boolean> {
  for (const step of steps) {
    // Alert does not show on the web.
    const ok = Platform.OS === 'web' ? typeof window !== 'undefined' && window.confirm(`${tr(TITLE)}\n\n${tr(SHORT[step])}`) : await new Promise<boolean>((resolve) =>
      Alert.alert(tr(TITLE), tr(SHORT[step]), [
        { text: tr('Not now'), style: 'cancel', onPress: () => resolve(false) },
        { text: tr('I agree'), onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) }),
    );
    if (!ok) return false;
    accept(step);
  }
  return true;
}
