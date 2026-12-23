// Touch screens swipe a paging ScrollView natively. With a mouse, a drag left or right turns the page too.
import { useEffect, useRef, type RefObject } from 'react';
import { Platform } from 'react-native';

export function useMouseSwipe(scroller: RefObject<unknown>, width: number, turn: (by: 1 | -1) => void) {
  const turnRef = useRef(turn);
  useEffect(() => { turnRef.current = turn; });
  useEffect(() => {
    if (Platform.OS !== 'web' || !width) return;
    const node = (scroller.current as any)?.getScrollableNode?.() as HTMLElement | undefined;
    if (!node) return;
    let startX: number | null = null;
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') startX = e.clientX; };
    const up = (e: PointerEvent) => {
      if (startX == null) return;
      const dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 40) turnRef.current(dx < 0 ? 1 : -1);
    };
    node.style.userSelect = 'none';
    node.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    return () => { node.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); };
  }, [scroller, width]);
}
