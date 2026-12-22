// True when the phone or browser asks for less motion (iOS "Reduce Motion", Android "Remove animations",
// the browser's prefers-reduced-motion). Screens then show the finished state of an animation instead of
// playing it, and never start a loop.
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setReduced(Boolean(v)); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v: boolean) => setReduced(Boolean(v)));
    return () => { live = false; sub?.remove?.(); };
  }, []);
  return reduced;
}
