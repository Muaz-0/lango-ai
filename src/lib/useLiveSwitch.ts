// Turning the Live Coach on or off. Always from a tap. Turning it on asks for the AI agreement (what is
// heard goes to the AI to be written down and coached) and for the microphone, in that order.
import { useCallback, useRef } from 'react';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { ensureAiConsent } from './consent';
import { setLive } from './liveCoach';
import { useStore } from './store';
import { useRouter } from 'expo-router';
import { mayUse } from './planState';

export function useLiveSwitch() {
  const { profile, patchProfile } = useStore();
  const busy = useRef(false);
  const router = useRouter();
  return useCallback(async (on: boolean): Promise<boolean> => {
    if (!on) { setLive({ on: false }); return true; }
    if (busy.current) return false;
    // Part of Lango Pro once the free days are over: the tap opens the Pro page and nothing is turned on.
    if (!mayUse('live')) { router.push({ pathname: '/pro', params: { from: 'live' } }); return false; }
    busy.current = true;
    try {
      if (!(await ensureAiConsent(profile, patchProfile))) return false;
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setLive({ note: 'mic' }); return false; }
      // The engine's code is fetched here, on the tap. If that fails, say so; the next tap tries again.
      try { await import('@/components/LiveCoachAgent'); } catch { setLive({ note: 'load' }); return false; }
      setLive({ on: true, saved: 0, note: '' });
      return true;
    } catch {
      setLive({ note: 'mic' });
      return false;
    } finally {
      busy.current = false;
    }
  }, [profile, patchProfile, router]);
}
