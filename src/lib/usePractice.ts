import { useCallback } from 'react';
import { useStore } from './store';
import { asTarget, isVariety, type Target, type Variety } from './target';

/** The language the person practices, saved in their profile. English unless they chose another. */
export function usePracticeLanguage() {
  const { profile, patchProfile } = useStore();
  const target: Target = asTarget(profile?.target);
  const variety: Variety = isVariety(profile?.variety) ? profile.variety : 'msa';
  const setPractice = useCallback(
    (t: Target, v: Variety) => {
      patchProfile({ target: t, variety: v });
    },
    [patchProfile],
  );
  return { target, variety, setPractice };
}
