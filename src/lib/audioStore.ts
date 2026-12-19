// Keeps recordings on this phone, in the app's own documents folder, so a session can play back what
// was said. Nothing is uploaded or shared from here, and nothing is ever deleted by Lango.
import { Directory, File, Paths } from 'expo-file-system';
import type { SavedAudio, TimedWord } from './types';

function folder(): Directory {
  const d = new Directory(Paths.document, 'lango-audio');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

const extOf = (uri: string, mime: string) => {
  const e = uri.split('?')[0].split('.').pop()?.toLowerCase();
  if (e && e.length <= 4) return e;
  return /wav/.test(mime) ? 'wav' : /webm/.test(mime) ? 'webm' : 'm4a';
};

/** Copies a recording into the app's documents. Null when it could not be kept (it is never required). */
export async function keepAudio(key: string, uri: string, mime: string, duration: number | null): Promise<SavedAudio | null> {
  try {
    const dest = new File(folder(), `${key}.${extOf(uri, mime)}`);
    if (!dest.exists) await new File(uri).copy(dest);
    return { ref: dest.uri, mime, duration };
  } catch (e) {
    console.warn('could not keep the recording', e);
    return null;
  }
}

/** A URI the player can open, or null when the file is gone (an older install, or storage cleared). */
export async function audioSource(a: SavedAudio | null | undefined): Promise<string | null> {
  if (!a?.ref) return null;
  try {
    return new File(a.ref).exists ? a.ref : null;
  } catch {
    return null;
  }
}

/** Word times of a recording, kept next to it. */
export async function keepWords(key: string, words: TimedWord[]) {
  try {
    const f = new File(folder(), `${key}.words.json`);
    if (!f.exists) f.create();
    await f.write(JSON.stringify(words));
  } catch {}
}

export async function loadWords(key: string): Promise<TimedWord[] | null> {
  try {
    const f = new File(folder(), `${key}.words.json`);
    return f.exists ? JSON.parse(await f.text()) : null;
  } catch {
    return null;
  }
}

/** Web only: phones save recordings from a file with keepAudio. */
export async function keepBlob(_key: string, _blob: Blob, _duration: number | null): Promise<SavedAudio | null> {
  return null;
}
