// What the learner has agreed to, and what still has to be asked. Pure, so it is unit tested.
//
// Three separate agreements, never bundled into one button:
// 1. Documents: the Terms of Service and the Privacy Policy, stored with the version that was shown.
// 2. Recording and AI processing: the microphone and what is sent to the AI services (`aiConsent`).
// 3. Voice recognition: the optional voiceprint agreement. It is never part of 1 or 2, and
//    refusing it changes nothing about recording or coaching.
import type { Profile } from './types';

/** The version of the Terms of Service and Privacy Policy now in force. Change it when either document changes. */
export const POLICY_VERSION = '2026-12-22';

// When the list of AI services changes, people who agreed before are asked again. Nebius was added on this date.
export const NOTICE_CHANGED = Date.UTC(2026, 11, 18);

export type ConsentStep = 'documents' | 'recording';
type P = Pick<Profile, 'aiConsent' | 'legal' | 'voiceprint'> | null | undefined;

/** The learner accepted the documents in the version now in force. */
export const hasDocuments = (p: P): boolean => p?.legal?.version === POLICY_VERSION && p.legal.at > 0;

/** The learner allowed recording and AI processing under the current notice. An agreement from before versions were stored still counts. */
export const hasRecordingConsent = (p: P): boolean => !!p?.aiConsent && p.aiConsent >= NOTICE_CHANGED;

/** What still has to be asked before anything is recorded or sent, in the order it is shown. */
export function stepsNeeded(p: P): ConsentStep[] {
  const steps: ConsentStep[] = [];
  if (!hasDocuments(p)) steps.push('documents');
  if (!hasRecordingConsent(p)) steps.push('recording');
  return steps;
}

/** What to store when a step is agreed to. */
export function acceptStep(step: ConsentStep, now: number): Partial<Profile> {
  return step === 'documents' ? { legal: { version: POLICY_VERSION, at: now } } : { aiConsent: now, aiConsentVersion: POLICY_VERSION };
}

// An earlier version stored an agreement to voice recognition before any voiceprint could be made
// (`profile.voiceprint`). Nothing asks for it any more: the one voice agreement is on the My voice page and is
// stored with the voiceprint itself (`profile.voiceId.consentAt`). These stay so stored agreements still load and merge.
export type Voiceprint = NonNullable<Profile['voiceprint']>;

/** The learner agreed to voice recognition and has not withdrawn. This is an agreement only: no voiceprint exists yet. */
export const voiceprintAgreed = (p: P): boolean => p?.voiceprint?.status === 'waiting';

/** Stored when the voiceprint agreement is accepted. `waiting`: agreed, nothing recorded, no voiceprint made. */
export const acceptVoiceprint = (now: number): Voiceprint => ({ consentAt: now, policyVersion: POLICY_VERSION, status: 'waiting' });

/** Stored when the agreement is withdrawn. The record of the withdrawal is kept so another device cannot bring the agreement back. */
export const withdrawVoiceprint = (v: Voiceprint, now: number): Voiceprint => ({ ...v, status: 'withdrawn', withdrawnAt: now });
