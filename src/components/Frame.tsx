import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Animated, Modal, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { createPortal } from './portal';

/**
 * On laptops the app runs inside a phone frame (see WebShell). Anything that sizes itself to "the screen" must use
 * the frame's screen, not the browser window, and popups belong inside the phone rather than over the whole page.
 */
type FrameInfo = { width: number; height: number; host: Element | null };
const FrameCtx = createContext<FrameInfo | null>(null);

/** The app's own screen size: the phone frame's screen on desktop web, otherwise the window. */
export function useScreenSize(): { width: number; height: number; framed: boolean } {
  const frame = useContext(FrameCtx);
  const win = useWindowDimensions();
  return frame ? { width: frame.width, height: frame.height, framed: true } : { width: win.width, height: win.height, framed: false };
}

/** Wraps the app inside the phone frame: measures the real screen and adds a layer for popups on top of it. */
export function AppFrame({ width, height, children }: { width: number; height: number; children: React.ReactNode }) {
  const [size, setSize] = useState({ width, height });
  const [host, setHost] = useState<Element | null>(null);
  const value = useMemo(() => ({ ...size, host }), [size, host]);
  return (
    <FrameCtx.Provider value={value}>
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          setSize((s) => (Math.abs(s.width - w) < 1 && Math.abs(s.height - h) < 1 ? s : { width: w, height: h }));
        }}
      >
        {children}
        <View ref={(el) => setHost((el as unknown as Element) ?? null)} style={StyleSheet.absoluteFill} pointerEvents="box-none" />
      </View>
    </FrameCtx.Provider>
  );
}

/**
 * A transparent modal. Inside the desktop phone frame it opens over the phone screen only, so the page's
 * heading and pitch stay visible; everywhere else it is a regular full-screen Modal.
 */
export function FrameModal({ visible, onRequestClose, children }: {
  visible: boolean; onRequestClose: () => void; children: React.ReactNode;
}) {
  const frame = useContext(FrameCtx);
  const host = Platform.OS === 'web' && createPortal ? frame?.host ?? null : null;
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!host || !visible) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: false }).start();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onRequestClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [host, visible, fade, onRequestClose]);

  if (!frame || Platform.OS !== 'web' || !createPortal) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose} statusBarTranslucent>
        {children}
      </Modal>
    );
  }
  if (!visible || !host) return null;
  return createPortal(
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]} role="dialog" aria-modal>
      {children}
    </Animated.View>,
    host,
  ) as React.ReactElement;
}
