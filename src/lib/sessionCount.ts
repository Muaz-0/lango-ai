// One rule for counting sessions, used by Home, Profile and Sessions so they always agree:
// a sample is someone else's example the learner opened, not their practice, and is never counted.
// No runtime imports, so the unit tests can run it directly.
import type { Session } from './types';

export const isSample = (s: Pick<Session, 'source'>) => s.source === 'sample';

/** The learner's own sessions, samples left out. */
export const ownSessions = <S extends Pick<Session, 'source'>>(sessions: S[]) => sessions.filter((s) => !isSample(s));

/** How many sessions are the learner's own, and how many samples are in the list as well. */
export function countSessions(sessions: Pick<Session, 'source'>[]) {
  let samples = 0;
  for (const s of sessions) if (isSample(s)) samples++;
  return { own: sessions.length - samples, samples };
}
