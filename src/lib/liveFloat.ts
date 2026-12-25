// The Live Coach in a meeting: a small window that stays on top of the call (Zoom, Meet, Teams in another
// tab or app) while Lango's own tab waits behind it. It is the sign that the coach is on, with the way to
// turn it off, so the person does not have to look at Lango while they talk.
//  - It only opens from a tap, and only while the Live Coach is on. It closes by itself when the coach is off
//    (if the coach stopped because the microphone was lost, it stays to say so, with a Close button).
//  - It listens to nothing itself: the engine in Lango's tab does (LiveCoachAgent). Closing that tab ends both.
//  - Laptop browsers that can do this (Chrome and Edge: Document Picture-in-Picture). Everywhere else
//    `canFloat()` is false and the app does not offer it.
//  - Plain page elements, no React and no timer: it redraws only when the coach's state changes.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { getLive, onLive, setLive } from './liveCoach';
import { colors } from './theme';

/** The words the window shows, already in the app language. */
/** lost, mic: what went wrong, said here too, because in a meeting this window is all the person looks at. */
export type FloatWords = { name: string; listening: string; paused: string; tip: string; one: string; many: (n: number) => string; off: string; lost: string; mic: string; close: string; lang: string; rtl: boolean };

type Pip = { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null };
const pip = (): Pip | null => (Platform.OS === 'web' && typeof window !== 'undefined' ? (window as unknown as { documentPictureInPicture?: Pip }).documentPictureInPicture ?? null : null);

export const canFloat = () => !!pip();

const never = () => () => {};
/** The same for components. False in a page prepared ahead of the browser, so both draw the same first. */
export const useCanFloat = () => useSyncExternalStore(never, canFloat, () => false);

let win: Window | null = null;
let opening: Promise<boolean> | null = null;
let stop: (() => void) | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const isOpen = () => !!win;
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Whether the small window is open right now. */
export const useFloat = () => useSyncExternalStore(subscribe, isOpen, isOpen);

function gone() {
  stop?.();
  stop = null;
  win = null;
  tell();
}

export function closeFloat() {
  const w = win;
  gone();
  try { w?.close(); } catch {}
}

/** Opens the small window. Call it from a tap: browsers refuse it otherwise. Resolves false when it could not open. */
export function openFloat(words: FloatWords): Promise<boolean> {
  // Two taps at once open one window.
  if (!opening) opening = open(words).finally(() => { opening = null; });
  return opening;
}

async function open(words: FloatWords): Promise<boolean> {
  const api = pip();
  if (!api || !getLive().on) return false;
  if (win) return true;
  stop?.();
  let w: Window;
  try { w = await api.requestWindow({ width: 340, height: 132 }); } catch { return false; }
  if (!getLive().on) { try { w.close(); } catch {} return false; }
  win = w;
  const d = w.document;
  d.title = words.name;
  d.documentElement.dir = words.rtl ? 'rtl' : 'ltr';
  d.documentElement.lang = words.lang;
  const el = (tag: string, css: string, parent: HTMLElement) => { const e = d.createElement(tag); e.style.cssText = css; parent.appendChild(e); return e; };
  d.body.style.cssText = `margin:0;height:100vh;box-sizing:border-box;padding:14px 16px;background:${colors.ink};color:#fff;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;display:flex;flex-direction:column;justify-content:center;gap:10px;overflow:hidden`;
  const row = el('div', 'display:flex;align-items:center;gap:10px;min-width:0', d.body);
  const dot = el('div', 'width:12px;height:12px;border-radius:6px;flex:none', row);
  const text = el('div', 'flex:1;min-width:0', row);
  const title = el('div', 'font-size:15px;font-weight:700;line-height:20px', text);
  const sub = el('div', 'font-size:12px;line-height:16px;opacity:.72;margin-top:2px', text);
  title.setAttribute('role', 'status');
  const off = el('button', `border:0;border-radius:999px;min-height:36px;padding:0 16px;font:600 13px system-ui,-apple-system,'Segoe UI',sans-serif;color:#fff;background:${colors.brand};cursor:pointer`, d.body);
  off.addEventListener('click', () => { if (getLive().on) setLive({ on: false }); else closeFloat(); });

  const draw = () => {
    const live = getLive();
    // The microphone was lost and the coach turned itself off: stay, and say so, instead of vanishing.
    if (!live.on && live.note === 'mic') {
      dot.style.background = 'rgba(255,255,255,.4)';
      title.textContent = words.mic;
      sub.textContent = '';
      off.textContent = words.close;
      return;
    }
    if (!live.on) { closeFloat(); return; }
    dot.style.background = live.listening ? colors.brand : 'rgba(255,255,255,.4)';
    title.textContent = live.listening ? words.listening : words.paused;
    sub.textContent = live.note === 'lost' ? words.lost : live.saved > 1 ? words.many(live.saved) : live.saved === 1 ? words.one : words.tip;
    off.textContent = words.off;
  };
  stop = onLive(draw);
  // The person closed the small window: the coach stays on, and Lango's own bar is still its sign.
  w.addEventListener('pagehide', () => { if (win === w) gone(); });
  draw();
  tell();
  return true;
}
