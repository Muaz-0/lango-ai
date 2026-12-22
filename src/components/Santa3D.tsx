// Santa in 3D exists on the web (Santa3D.web.tsx). On phones built as native apps, 3D needs a native
// graphics module that the app does not include yet, so this file says "no 3D here" and the Santa screen
// uses the drawn (2D) Santa and farewell instead.
import type { SantaMood } from '@/components/SantaCharacter';

export type Santa3DNote = { label: string; text: string; color: string };
export type SantaTurner = { set: (fn: ((dx: number) => void) | null) => void };
export type Santa3DProps = {
  mood: SantaMood;
  laughing: boolean;
  /** The line he is saying and its speech key, for his mouth. */
  line?: string;
  lineKey?: string;
  reduced: boolean;
  /** The band of the screen (pixels from the top) where he stands while talking. */
  slotTop: number;
  slotHeight: number;
  /** Set to start the goodbye: what flies into his bag. */
  farewell: Santa3DNote[] | null;
  /** Filled with a function that turns him when the learner drags. */
  turner: SantaTurner;
  /** true when 3D is running, false when it cannot be used on this device. */
  onReady: (ok: boolean) => void;
  onFarewellDone: () => void;
  /** The moment in the goodbye for his last line. */
  onCue: () => void;
  /** The moment in the goodbye when he turns to his bag and starts talking about what he gathered. */
  onPack: () => void;
  /** Set to true once that line has been said, so the scene may end. */
  lineSaid: boolean;
  captionTop: number;
};

export const SANTA_3D = false;

export function Santa3D(_: Santa3DProps) {
  return null;
}
