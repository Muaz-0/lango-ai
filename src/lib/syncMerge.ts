// Joining the practice history of two devices without losing anything. Pure, so it is unit tested.
import type { Mastery, MasteryItem, Profile, Session } from './types';
import type { Scenario } from './scenarios';

export type SyncData = { profile: Profile | null; sessions: Session[]; mastery: Mastery[] };

/** Recordings live only on the device that made them, so they never travel with the data. */
export function forUpload(d: SyncData): SyncData {
  return {
    // The voiceprint is biometric data: like recordings, it stays on the device that made it.
    profile: d.profile ? { ...d.profile, reminder: null, voiceId: undefined, voicePromptOff: undefined } : null,
    sessions: d.sessions.map(({ audio: _a, ...s }) => s as Session),
    mastery: d.mastery.map((m) => ({
      ...m,
      originalAudio: null,
      final: m.final ? { ...m.final, audio: null } : m.final,
      items: m.items.map((it) => ({ ...it, audio: null, lastTry: null })),
    })),
  };
}

const newer = <T extends { updatedAt?: number }>(a: T | null | undefined, b: T | null | undefined) =>
  !a ? b : !b ? a : (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;

/** Keeps the best of two records of the same correction: verified wins, local audio is kept. */
function mergeItem(local: MasteryItem | undefined, remote: MasteryItem): MasteryItem {
  if (!local) return remote;
  const verified = local.verified || remote.verified;
  return {
    ...local,
    attempts: Math.max(local.attempts, remote.attempts),
    hints: Math.max(local.hints, remote.hints),
    verified,
    verifiedAt: verified ? Math.min(local.verifiedAt || Infinity, remote.verifiedAt || Infinity) : undefined,
    // Audio exists only here; the other device's record has none.
    audio: local.audio ?? null,
    audioVerified: local.audio ? local.audioVerified : false,
  };
}

function mergeMastery(local: Mastery | undefined, remote: Mastery): Mastery {
  if (!local) return remote;
  const base = (remote.updatedAt || 0) > (local.updatedAt || 0) ? remote : local;
  const mastered = local.status === 'mastered' || remote.status === 'mastered';
  return {
    ...base,
    originalAudio: local.originalAudio ?? null,
    items: base.items.map((it, i) => mergeItem(local.items[i], remote.items[i] ?? it)),
    status: mastered ? 'mastered' : 'practicing',
    rounds: Math.max(local.rounds || 0, remote.rounds || 0) || undefined,
    completedAt: mastered ? Math.max(local.completedAt || 0, remote.completedAt || 0) || undefined : undefined,
    // The local final take keeps its audio; a final made on the other device is kept as text.
    final: local.final?.audio ? local.final : (remote.final || local.final || null),
  };
}

type Voiceprint = NonNullable<Profile['voiceprint']>;
const changedAt = (v: Voiceprint | null | undefined) => (v ? Math.max(v.consentAt || 0, v.withdrawnAt || 0) : 0);

/** Two devices: the latest decision wins, whichever profile was edited last for other reasons. */
export function mergeVoiceprint(a: Voiceprint | null | undefined, b: Voiceprint | null | undefined): Voiceprint | undefined {
  const pick = changedAt(b) > changedAt(a) ? b : a ?? b;
  return pick ?? undefined;
}

/** Two devices: the acceptance of the newest version is kept, and of the same version the first one given. */
export function mergeLegal(a: Profile['legal'], b: Profile['legal']): Profile['legal'] {
  if (!a || !b) return a ?? b;
  if (a.version !== b.version) return a.version > b.version ? a : b;
  return a.at <= b.at ? a : b;
}

/**
 * Agreements follow their own dates, not the date the profile was last edited: accepting the documents on one
 * device and withdrawing voice recognition on another must both survive. Fields nobody set stay absent.
 */
function consents(a: Profile | null | undefined, b: Profile | null | undefined): Partial<Profile> {
  const out: Partial<Profile> = {};
  const legal = mergeLegal(a?.legal, b?.legal);
  if (legal) out.legal = legal;
  const voiceprint = mergeVoiceprint(a?.voiceprint, b?.voiceprint);
  if (voiceprint) out.voiceprint = voiceprint;
  const version = ((b?.aiConsent || 0) > (a?.aiConsent || 0) ? b : a)?.aiConsentVersion;
  if (version || a?.aiConsentVersion || b?.aiConsentVersion) out.aiConsentVersion = version;
  const asked = Math.max(a?.voiceAsked || 0, b?.voiceAsked || 0);
  if (asked) out.voiceAsked = asked;
  return out;
}

/**
 * Scenarios the learner described ("Create your own scenario"): every one from both devices, and of the same
 * one the copy changed last. A deleted one is an empty record with its time, so the other device cannot bring it back.
 */
export function mergeScenarios(a: Scenario[] | undefined, b: Scenario[] | undefined): Scenario[] | undefined {
  if (!a?.length && !b?.length) return a ?? b;
  const byId = new Map<string, Scenario>();
  for (const s of [...(a || []), ...(b || [])]) {
    if (!s || typeof s.id !== 'string') continue;
    const have = byId.get(s.id);
    // At the same time, the deletion wins on both devices.
    if (!have || (s.at || 0) > (have.at || 0) || ((s.at || 0) === (have.at || 0) && s.gone && !have.gone)) byId.set(s.id, s);
  }
  const all = [...byId.values()].sort((x, y) => (y.at || 0) - (x.at || 0));
  return [...all.filter((s) => !s.gone), ...all.filter((s) => s.gone).slice(0, 40)];
}

/**
 * Everything from both sides: sessions by id (this device's copy wins, it may hold the recording),
 * correction journeys by session, and the most recently changed profile, keeping this device's
 * own settings such as reminders.
 */
export function mergeData(local: SyncData, remote: SyncData | null): SyncData {
  if (!remote) return local;
  const byId = new Map<string, Session>();
  for (const s of remote.sessions || []) byId.set(s.id, s);
  for (const s of local.sessions) {
    // This device's copy wins, but a Learning Loop second attempt made on the other device is kept when it is newer.
    const other = byId.get(s.id);
    const retry = (other?.retry?.createdAt || 0) > (s.retry?.createdAt || 0) ? other!.retry : s.retry;
    byId.set(s.id, retry ? { ...s, retry } : s);
  }
  const sessions = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 300);

  const bySession = new Map<string, Mastery>();
  for (const m of local.mastery) bySession.set(m.sessionId, m);
  for (const m of remote.mastery || []) bySession.set(m.sessionId, mergeMastery(bySession.get(m.sessionId), m));
  const mastery = [...bySession.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const winner = newer(local.profile, remote.profile);
  // Scenarios written on either device are all kept, whichever profile was edited last.
  const scenarios = mergeScenarios(local.profile?.scenarios, remote.profile?.scenarios);
  const profile = winner
    ? { ...winner, ...(scenarios ? { scenarios } : null), reminder: local.profile?.reminder ?? null, voiceId: local.profile?.voiceId, voicePromptOff: local.profile?.voicePromptOff, aiConsent: Math.max(local.profile?.aiConsent || 0, remote.profile?.aiConsent || 0) || undefined, guideSeen: local.profile?.guideSeen || remote.profile?.guideSeen || undefined, ...consents(local.profile, remote.profile) }
    : null;
  return { profile, sessions, mastery };
}
