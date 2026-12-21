// The learner's profile photo. On the web the browser's own file picker is used and the picture is
// cut to a small square (192 px JPEG, usually 10 to 20 KB) before it is saved, so it never makes the
// saved data or a sync heavy. Phone builds would need an image picker module, which is not in the
// app yet, so there the avatar shows the learner's initial instead.
import { Platform } from 'react-native';

export const canPickPhoto = Platform.OS === 'web' && typeof document !== 'undefined';
const SIZE = 192;

/** Opens the file picker and resolves with a square JPEG data URL, or null if nothing usable was chosen. */
export function pickPhoto(): Promise<string | null> {
  if (!canPickPhoto) return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file || !file.type.startsWith('image/') || file.size > 15 * 1024 * 1024) return resolve(null);
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          const canvas = document.createElement('canvas');
          canvas.width = SIZE;
          canvas.height = SIZE;
          const ctx = canvas.getContext('2d');
          if (!ctx || !side) return resolve(null);
          ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          resolve(null);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    };
    input.click();
  });
}
