// Deleting recordings while keeping the text: every place that could still play a deleted file lets go of it,
// so no play button is left pointing at nothing. Pure, so it is unit tested. The files themselves are deleted
// by the caller (audioStore).
import type { Learning, Mastery, Session } from './types';

type Data = { sessions: Session[]; mastery?: Mastery[]; learning?: Learning };

/**
 * What else plays a session's recording. The paragraph in the practice library uses the very same file as its
 * "before", so deleting the recording removes it there too: the learner is told before it happens.
 */
export function recordingUsers(d: Data, sessionId: string): { ref: string | null; library: boolean } {
  const ref = d.sessions.find((s) => s.id === sessionId)?.audio || null;
  return { ref, library: !!ref && (d.mastery || []).some((m) => m.originalAudio === ref) };
}

/** The same data with every mention of these recordings (or of all recordings) removed. Text, scores and practice results stay. */
export function withoutRecordings<T extends Data>(d: T, refs: Set<string> | 'all'): T {
  const gone = (r: string | null | undefined): r is string => !!r && (refs === 'all' || refs.has(r));
  const sessions = d.sessions.map((s) => (gone(s.audio) ? { ...s, audio: null } : s));
  const mastery = (d.mastery || []).map((m) => {
    const items = m.items.map((it) => (gone(it.audio) || gone(it.lastTry) ? { ...it, audio: gone(it.audio) ? null : it.audio, audioVerified: gone(it.audio) ? false : it.audioVerified, lastTry: gone(it.lastTry) ? null : it.lastTry } : it));
    const changed = gone(m.originalAudio) || gone(m.final?.audio) || items.some((it, i) => it !== m.items[i]);
    return changed ? { ...m, originalAudio: gone(m.originalAudio) ? null : m.originalAudio, final: m.final && gone(m.final.audio) ? { ...m.final, audio: null } : m.final, items } : m;
  });
  const learning = d.learning
    ? { ...d.learning, skills: d.learning.skills.map((k) => (k.attempts.some((a) => gone(a.audio)) ? { ...k, attempts: k.attempts.map((a) => (gone(a.audio) ? { ...a, audio: null } : a)) } : k)) }
    : d.learning;
  return { ...d, sessions, ...(d.mastery ? { mastery } : null), ...(d.learning ? { learning } : null) };
}

/** Every recording these records point at. */
export function allRecordings(d: Data): string[] {
  const out = new Set<string>();
  const add = (r: string | null | undefined) => { if (r) out.add(r); };
  d.sessions.forEach((s) => add(s.audio));
  (d.mastery || []).forEach((m) => { add(m.originalAudio); add(m.final?.audio); m.items.forEach((it) => { add(it.audio); add(it.lastTry); }); });
  (d.learning?.skills || []).forEach((k) => k.attempts.forEach((a) => add(a.audio)));
  return [...out];
}
