// Keeps recordings in this browser (IndexedDB), so a session can play back what was said.
// Nothing is uploaded or shared from here, and nothing is ever deleted by Lango.
import type { SavedAudio, TimedWord } from './types';

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('lango-audio', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio');
        if (!d.objectStoreNames.contains('words')) d.createObjectStore('words');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Ask the browser not to clear these on its own when space runs low. It may still say no.
    navigator.storage?.persist?.().catch(() => {});
  }
  return dbp;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function keepAudio(key: string, uri: string, mime: string, duration: number | null): Promise<SavedAudio | null> {
  try {
    const blob = await (await fetch(uri)).blob();
    await run('audio', 'readwrite', (s) => s.put(blob, key));
    return { ref: `idb:${key}`, mime: blob.type || mime, duration };
  } catch (e) {
    console.warn('could not keep the recording', e);
    return null;
  }
}

/** Saves a recording made in the page (already a Blob). */
export async function keepBlob(key: string, blob: Blob, duration: number | null): Promise<SavedAudio | null> {
  try {
    await run('audio', 'readwrite', (s) => s.put(blob, key));
    return { ref: `idb:${key}`, mime: blob.type || 'audio/webm', duration };
  } catch {
    return null;
  }
}

const urls = new Map<string, string>();
export async function audioSource(a: SavedAudio | null | undefined): Promise<string | null> {
  if (!a?.ref) return null;
  if (!a.ref.startsWith('idb:')) return a.ref;
  const hit = urls.get(a.ref);
  if (hit) return hit;
  try {
    const blob = await run<Blob | undefined>('audio', 'readonly', (s) => s.get(a.ref.slice(4)));
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urls.set(a.ref, url);
    return url;
  } catch {
    return null;
  }
}

export async function keepWords(key: string, words: TimedWord[]) {
  try {
    await run('words', 'readwrite', (s) => s.put(words, key));
  } catch {}
}

export async function loadWords(key: string): Promise<TimedWord[] | null> {
  try {
    return (await run<TimedWord[] | undefined>('words', 'readonly', (s) => s.get(key))) || null;
  } catch {
    return null;
  }
}
