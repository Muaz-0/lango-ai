// The guide on Home: which parts of the screen it can point at, and whether it is open.
// A part registers itself with guideTarget('week') as its ref; the tour (GuideTour, loaded only when the
// guide is opened) asks where that part is on screen. It opens on a tap, and by itself once on a first visit.
import { useSyncExternalStore, type ComponentRef, type ComponentType } from 'react';
import type { View } from 'react-native';

/** A mounted View (what a ref to one holds). */
export type ViewNode = ComponentRef<typeof View>;

export type GuideKey = 'live' | 'week' | 'today' | 'guide' | 'tab-practice' | 'tab-learn' | 'tab-performance' | 'tab-profile';
export type Box = { x: number; y: number; w: number; h: number };
type Scroller = { scrollTo: (o: { y: number; animated?: boolean }) => void };

const targets = new Map<string, ViewNode>();
const refs = new Map<string, (node: ViewNode | null) => void>();
let scroller: Scroller | null = null;
let tour: ComponentType | null = null;
const listeners = new Set<() => void>();

/** A stable ref callback for one part of the screen. */
export function guideTarget(key: GuideKey) {
  let f = refs.get(key);
  if (!f) {
    f = (node) => { if (node) targets.set(key, node); else targets.delete(key); };
    refs.set(key, f);
  }
  return f;
}

/** Where a part is in the window right now, or null when it is not on screen. */
export function measureTarget(key: GuideKey): Promise<Box | null> {
  return measureView(targets.get(key));
}

export function measureView(node: ViewNode | null | undefined): Promise<Box | null> {
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const end = (b: Box | null) => { if (!done) { done = true; clearTimeout(timer); resolve(b); } };
    const timer = setTimeout(() => end(null), 400);
    try { node.measureInWindow((x, y, w, h) => end(w > 0 && h > 0 ? { x, y, w, h } : null)); } catch { end(null); }
  });
}

/** Home gives its list here while it is on screen, so the tour can bring a part into view. */
export function setGuideScroller(s: Scroller | null) { scroller = s; }
let listY = 0;
/** Moves Home's list (no animation) and remembers where it was put. */
export function guideScrollTo(y: number) {
  listY = Math.max(0, y);
  scroller?.scrollTo({ y: listY, animated: false });
}
/** Where the tour last put the list. `set` corrects it when the list could not go that far. */
export const guideListY = (set?: number) => { if (set != null) listY = Math.max(0, set); return listY; };

function subscribe(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
const current = () => tour;

/** The tour to show, or null while the guide is closed. */
export const useGuide = () => useSyncExternalStore(subscribe, current, current);

export function closeGuide() {
  if (!tour) return;
  tour = null;
  listeners.forEach((f) => f());
}

/** Opens the guide: fetches its code on this tap. Returns false when it could not be loaded. */
export async function openGuide(): Promise<boolean> {
  try {
    const m = await import('@/components/GuideTour');
    tour = m.GuideTour;
    listeners.forEach((f) => f());
    return true;
  } catch {
    return false;
  }
}

/** The short "how to use this page" card of one tab. Null while none is open. */
export type Section = 'practice' | 'record' | 'performance' | 'profile';
let section: Section | null = null;
export const useSection = () => useSyncExternalStore(subscribe, () => section, () => null);
export function openSection(s: Section | null) {
  section = s;
  listeners.forEach((f) => f());
}
