// Keeps the learner's own recordings so they can hear their mistakes and corrections later.
// Phones: files in the app's document folder (recordings in the cache folder can be wiped by the
// system). Web: blobs in IndexedDB (a blob: URL dies with the page). Recordings stay on this device.
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

/** A saved recording: "file:<uri>" on phones, "idb:<key>" on the web. */
export type AudioRef = string;

const DB = 'lango-audio';
const STORE = 'clips';

// One connection for the whole session; opening a new one for every read leaked connections.
let opened: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!opened) {
    opened = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const d = req.result;
        // Another tab upgrading or the browser closing it: open afresh next time.
        d.onversionchange = () => { d.close(); opened = null; };
        d.onclose = () => { opened = null; };
        resolve(d);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('indexedDB blocked'));
    }).catch((e) => {
      opened = null;
      throw e;
    });
  }
  return opened;
}

/** Rejects after `ms`, so storage that never answers cannot hold up the app. */
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('storage timed out')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

function folder() {
  const dir = new Directory(Paths.document, 'recordings');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/**
 * Copies a fresh recording (a temporary file or blob: URL) into lasting storage.
 * Returns null if it could not be kept; the caller carries on without playback.
 */
export async function keepRecording(uri: string | null | undefined, name: string): Promise<AudioRef | null> {
  if (!uri) return null;
  try {
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      if (!blob.size) return null;
      // The result screen waits for this, so give up on storage that hangs (some private modes).
      await within(idb('readwrite', (s) => s.put(blob, name)), 5000);
      return `idb:${name}`;
    }
    const src = new File(uri);
    const ext = (src.extension || '.m4a').replace(/^\./, '') || 'm4a';
    const dest = new File(folder(), `${name}.${ext}`);
    if (dest.exists) dest.delete();
    await src.copy(dest);
    return `file:${dest.uri}`;
  } catch (e) {
    console.warn('could not keep recording', e);
    return null;
  }
}

const urls = new Map<string, string>();

/** A URI the audio player can open, or null when the recording is gone. */
export async function audioUri(ref: AudioRef | null | undefined): Promise<string | null> {
  if (!ref) return null;
  try {
    if (ref.startsWith('idb:')) {
      const cached = urls.get(ref);
      if (cached) return cached;
      const blob = await idb<Blob | undefined>('readonly', (s) => s.get(ref.slice(4)));
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      urls.set(ref, url);
      return url;
    }
    if (ref.startsWith('file:')) {
      const f = new File(ref.slice(5));
      return f.exists ? f.uri : null;
    }
  } catch {}
  return null;
}

/**
 * Whether a saved recording is still on this device. Only looks it up; the sound itself is not read,
 * so a screen can decide to show a play button without loading anything.
 */
export async function audioExists(ref: AudioRef | null | undefined): Promise<boolean> {
  if (!ref) return false;
  try {
    if (ref.startsWith('idb:')) return (await within(idb<IDBValidKey | undefined>('readonly', (s) => s.getKey(ref.slice(4))), 4000)) !== undefined;
    if (ref.startsWith('file:')) return new File(ref.slice(5)).exists;
    return false;
  } catch {
    // Storage did not answer: leave the button, and the tap itself reports a missing recording.
    return true;
  }
}

/** The raw audio, for decoding on the web (exact clip playback). */
export async function audioBlob(ref: AudioRef): Promise<Blob | null> {
  if (!ref.startsWith('idb:')) return null;
  try {
    return (await idb<Blob | undefined>('readonly', (s) => s.get(ref.slice(4)))) || null;
  } catch {
    return null;
  }
}

export async function dropRecording(ref: AudioRef | null | undefined) {
  if (!ref) return;
  try {
    if (ref.startsWith('idb:')) {
      const u = urls.get(ref);
      if (u) URL.revokeObjectURL(u);
      urls.delete(ref);
      await idb('readwrite', (s) => s.delete(ref.slice(4)));
    } else if (ref.startsWith('file:')) {
      const f = new File(ref.slice(5));
      if (f.exists) f.delete();
    }
  } catch {}
}

/** Kept recordings whose name starts with `prefix` (the Live Coach's parts that were never sent). */
export async function recordingsNamed(prefix: string): Promise<AudioRef[]> {
  try {
    if (Platform.OS === 'web') {
      const keys = await within(idb<IDBValidKey[]>('readonly', (s) => s.getAllKeys()), 5000);
      return keys.map(String).filter((k) => k.startsWith(prefix)).map((k) => `idb:${k}`);
    }
    const dir = new Directory(Paths.document, 'recordings');
    if (!dir.exists) return [];
    return dir.list().filter((f): f is File => f instanceof File && f.name.startsWith(prefix)).map((f) => `file:${f.uri}`);
  } catch {
    return [];
  }
}

/** Erases every kept recording (used by "Delete all my data"). */
export async function dropAllRecordings() {
  try {
    if (Platform.OS === 'web') {
      await idb('readwrite', (s) => s.clear());
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    } else {
      const dir = new Directory(Paths.document, 'recordings');
      if (dir.exists) dir.delete();
    }
  } catch {}
}
