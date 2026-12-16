import { useCallback } from 'react';
import { useStore } from './store';
import { isVariety, type Target, type Variety } from './target';

/** The language the person practices, saved in their profile. English unless they chose Arabic. */
export function usePracticeLanguage() {
  const { profile, saveProfile } = useStore();
  const target: Target = profile?.target === 'ar' ? 'ar' : 'en';
  const variety: Variety = isVariety(profile?.variety) ? profile.variety : 'msa';
  const setPractice = useCallback(
    (t: Target, v: Variety) => {
      if (profile) saveProfile({ ...profile, target: t, variety: v });
    },
    [profile, saveProfile],
  );
  return { target, variety, setPractice };
}
