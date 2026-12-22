// Serves the Santa character model to the Santa screen. Reached through api/health.js (?asset=santa): the hosting
// plan allows twelve server functions and the app already has twelve, so this cannot be a thirteenth file in api/.
// The model is a purchased asset: licensed for use inside the app, not for publishing as a file, so it is
// not in the repository. It is kept in the key-value store in pieces and handed out from here.
// GET ?asset=santa&v=<fingerprint>  returns the whole file (cached for a long time: the address names the exact file).
// GET ?asset=santa&status=1         a few bytes saying whether the file is here (the owner's set-up page asks this).
// POST                  stores one piece, and only if its fingerprint is the one written in _lib/santaModel.js.
//                       Nothing else can be stored through this endpoint, which is why it needs no password.
import crypto from 'node:crypto';
import { cors, readBody, send, trace } from './util.js';
import { kvGet, kvReady, kvSet } from './kv.js';
import { MANIFEST } from './santaModel.js';

const VERSION = MANIFEST.sha256.slice(0, 12);
const key = (i) => `asset:santa:${VERSION}:${i}`;
// Written once every piece is in the store and they add up to the file: one tiny read answers "is it here?".
const READY = `asset:santa:${VERSION}:ready`;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// The joined file, kept while this server instance is warm, so the store is read once and not on every request.
let kept = null;

async function whole() {
  if (kept) return kept;
  const parts = await Promise.all(MANIFEST.parts.map((_, i) => kvGet(key(i))));
  if (parts.some((p) => typeof p !== 'string')) return null;
  const file = Buffer.concat(parts.map((p) => Buffer.from(p, 'base64')));
  if (file.length !== MANIFEST.bytes || sha(file) !== MANIFEST.sha256) return null;
  kept = file;
  return file;
}

export async function santaModel(req, res) {
  cors(res);
  trace(req, res, 'santa-model');
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (!kvReady()) return send(res, 404, { error: 'no_store' });
  try {
    if (req.method === 'POST') {
      const body = await readBody(req);
      const i = Number(body?.part);
      // A piece is 600 KB, which is 800,000 letters in base64: anything longer is not a piece of the model.
      if (!Number.isInteger(i) || i < 0 || i >= MANIFEST.parts.length || typeof body.data !== 'string' || body.data.length > 820000) return send(res, 400, { error: 'bad_part' });
      const bytes = Buffer.from(body.data, 'base64');
      if (sha(bytes) !== MANIFEST.parts[i]) return send(res, 403, { error: 'not_the_model' });
      await kvSet(key(i), body.data);
      let ready = false;
      if (i === MANIFEST.parts.length - 1) { ready = Boolean(await whole()); if (ready) await kvSet(READY, 1); }
      return send(res, 200, { ok: true, part: i, ready });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method' });
    if (req.query?.status) {
      res.setHeader('Cache-Control', 'no-store');
      let ready = Boolean(kept) || Boolean(await kvGet(READY));
      // Pieces stored before the "ready" note existed: the owner's page finds them and writes the note.
      if (!ready && (await whole())) { await kvSet(READY, 1); ready = true; }
      return send(res, 200, { ready, bytes: MANIFEST.bytes, version: VERSION });
    }
    // Only the one address the app asks for is answered with the file. Any other is refused in a few bytes,
    // so nobody can make the server read and send megabytes by inventing addresses.
    if (req.query?.v !== VERSION) {
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      return send(res, 400, { error: 'version' });
    }
    const file = kept || ((await kvGet(READY)) ? await whole() : null);
    if (!file) {
      // "Not here yet" is remembered for a short time only, so Santa appears soon after the owner uploads him.
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=20');
      return send(res, 404, { error: 'not_uploaded' });
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Content-Length', String(file.length));
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    return res.end(file);
  } catch (e) {
    console.error('santa-model failed', e?.message);
    return send(res, 502, { error: 'store' });
  }
}
