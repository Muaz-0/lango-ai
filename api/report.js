// Lets people flag AI feedback that is wrong or inappropriate (Google Play AI content policy).
// Only the AI's own output and the reason are recorded, never the recording.
import { cors, readBody, send } from './_lib/util.js';

const REASONS = new Set(['wrong', 'offensive', 'other']);

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  const b = (await readBody(req).catch(() => ({}))) || {};
  const reason = REASONS.has(b.reason) ? b.reason : 'other';
  const feedback = String(b.feedback || '').slice(0, 1200);
  console.log('feedback report', JSON.stringify({ reason, platform: String(b.platform || '').slice(0, 10), feedback }));
  send(res, 200, { ok: true });
}
