// Santa Lango in real 3D, on the web. One canvas fills the screen behind the controls: while he talks he
// stands in his band at the top, and for the goodbye the same scene opens up to the whole screen, so he
// turns and walks to his sleigh without a cut.
// The 3D code (three.js) is loaded only here, after the Santa screen opened. If it cannot load, or the
// browser has no WebGL, onReady(false) is called and the screen uses the drawn (2D) Santa instead.
// His mouth follows the real sound of his voice (speechLevel); when that cannot be measured, the letters
// of the line at the real audio position.
import { createElement, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import { openness } from '@/components/SantaCharacter';
import { speechClock, speechLevel } from '@/lib/voice';
import { API_BASE } from '@/lib/api';
import { SANTA_MODEL_VERSION } from '@/lib/santa3d/modelVersion';
import { useT } from '@/lib/useT';
import { colors } from '@/lib/theme';
import type { SantaWorld } from '@/lib/santa3d/world';
import type { Santa3DProps } from '@/components/Santa3D';

export const SANTA_3D = true;

export function Santa3D({ mood, laughing, line, lineKey, reduced, slotTop, slotHeight, farewell, turner, onReady, onFarewellDone, onCue, onPack, lineSaid, captionTop }: Santa3DProps) {
  const { t } = useT();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const fade = useRef<HTMLDivElement | null>(null);
  const world = useRef<SantaWorld | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [caption, setCaption] = useState<'pack' | null>(null);
  const [on, setOn] = useState(false);
  // What the frame loop reads; kept in a ref so talking never re-creates the scene.
  const now = useRef({ line, lineKey, onReady, onFarewellDone, onCue, onPack });
  useEffect(() => { now.current = { line, lineKey, onReady, onFarewellDone, onCue, onPack }; });

  useEffect(() => {
    let gone = false;
    const fail = () => { if (!gone) now.current.onReady(false); };
    const slow = setTimeout(fail, 8000);
    // The 3D code is fetched once the screen is on show and the browser is idle, so it never delays the
    // first picture. His place stays empty for that moment (the owner asked for no drawn Santa first).
    const idle: (f: () => void) => void = (globalThis as any).requestIdleCallback ? (f) => (globalThis as any).requestIdleCallback(f, { timeout: 1200 }) : (f) => setTimeout(f, 300);
    idle(() => { if (gone) return; import('@/lib/santa3d/world').then(({ SantaWorld }) => {
      clearTimeout(slow);
      if (gone || !canvas.current) return;
      try {
        world.current = new SantaWorld({
          canvas: canvas.current,
          // The app's own setting arrives a moment later (see the effect below); the browser's is known now.
          reduced: reduced || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
          mouth: () => {
            const { line: text, lineKey: key } = now.current;
            const level = speechLevel(key);
            if (level != null) return level;
            const c = speechClock();
            if (!text || !c || (key && c.key !== key)) return 0.1;
            const dur = c.duration > 0 ? c.duration : text.length / 14;
            const i = Math.min(text.length - 1, Math.floor(Math.min(1, c.at / dur) * text.length));
            return (openness(text[i] || ' ') + openness(text[i + 1] || ' ')) / 2;
          },
          onFade: (v) => { if (fade.current) fade.current.style.opacity = String(v); },
          onCaption: setCaption,
          onFarewellDone: () => now.current.onFarewellDone(),
          onLost: () => now.current.onReady(false),
          onCue: () => now.current.onCue(),
          onPack: () => now.current.onPack(),
          // The character model, when the app was built with its address. He is shown once it is here.
          // It is served by the app's own server (api/health.js with ?asset=santa), or from another address when one is set.
          modelUrl: process.env.EXPO_PUBLIC_SANTA_MODEL_URL || `${API_BASE}/api/health?asset=santa&v=${SANTA_MODEL_VERSION}`,
          onShown: () => now.current.onReady(true),
        });
        setOn(true);
      } catch { fail(); }
    }).catch(() => { clearTimeout(slow); fail(); }); });
    return () => { gone = true; clearTimeout(slow); world.current?.dispose(); world.current = null; };
    // The scene is made once. `reduced` is read when it is made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (on && box.w > 0) world.current?.resize(box.w, box.h, slotTop, slotHeight); }, [on, box, slotTop, slotHeight]);
  useEffect(() => { if (world.current) { world.current.mood = mood; world.current.laughing = laughing; } }, [on, mood, laughing]);
  useEffect(() => { if (on && reduced) world.current?.setReduced(true); }, [on, reduced]);
  useEffect(() => { if (on && lineSaid) world.current?.voiceEnded(); }, [on, lineSaid]);
  useEffect(() => { if (on && farewell) world.current?.startFarewell(farewell); }, [on, farewell]);
  useEffect(() => { turner.set((dx: number) => world.current?.drag(dx)); return () => turner.set(null); }, [turner]);

  return (
    <View
      style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}
      onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1) setBox({ w, h }); }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {createElement('canvas', { ref: canvas, 'aria-hidden': true, style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', display: 'block' } })}
      {caption && !line ? (
        <View style={[styles.caption, { top: captionTop }]}>
          <T w="semibold" size={15} color={colors.white} style={{ textAlign: 'center' }}>{t('Santa is packing what he learned...')}</T>
        </View>
      ) : null}
      {createElement('div', { ref: fade, style: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, background: '#FFFFFF', opacity: 0, pointerEvents: 'none' } })}
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
});
