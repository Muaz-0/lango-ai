// Serves the Santa character model to the Santa screen.
// The model is a purchased asset: licensed for use inside the app, not for publishing as a file, so it is
// not in the repository. It is kept in the key-value store in pieces and handed out from here.
// GET  returns the whole file (cached for a long time: the address carries the file's fingerprint).
// POST stores one piece, and only if its fingerprint is the one written in _lib/santaModel.js. Nothing else
// can be stored through this endpoint, which is why it needs no password.
import crypto from 'node:crypto';
import { cors, readBody, send, trace } from './_lib/util.js';
import { kvGet, kvReady, kvSet } from './_lib/kv.js';
import { MANIFEST } from './_lib/santaModel.js';

const key = (i) => `asset:santa:${MANIFEST.sha256.slice(0, 12)}:${i}`;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

export const config = { api: { bodyParser: { sizeLimit: '2mb' } } };

export default async function handler(req, res) {
  cors(res);
  trace(req, res, 'santa-model');
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (!kvReady()) return send(res, 404, { error: 'no_store' });
  try {
    if (req.method === 'POST') {
      const body = await readBody(req, 2 * 1024 * 1024);
      const i = Number(body?.part);
      if (!Number.isInteger(i) || i < 0 || i >= MANIFEST.parts.length || typeof body.data !== 'string') return send(res, 400, { error: 'bad_part' });
      const bytes = Buffer.from(body.data, 'base64');
      if (sha(bytes) !== MANIFEST.parts[i]) return send(res, 403, { error: 'not_the_model' });
      await kvSet(key(i), body.data);
      return send(res, 200, { ok: true, part: i });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method' });
    const parts = await Promise.all(MANIFEST.parts.map((_, i) => kvGet(key(i))));
    if (parts.some((p) => typeof p !== 'string')) return send(res, 404, { error: 'not_uploaded' });
    const file = Buffer.concat(parts.map((p) => Buffer.from(p, 'base64')));
    if (file.length !== MANIFEST.bytes) return send(res, 404, { error: 'incomplete' });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Content-Length', String(file.length));
    // The address carries the fingerprint (?v=), so the file behind it never changes.
    res.setHeader('Cache-Control', req.query?.v ? 'public, max-age=31536000, s-maxage=31536000, immutable' : 'no-store');
    return res.end(file);
  } catch (e) {
    console.error('santa-model failed', e?.message);
    return send(res, 502, { error: 'store' });
  }
}
