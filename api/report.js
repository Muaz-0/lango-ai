// Lets people flag AI feedback that is wrong or inappropriate (Google Play AI content policy).
// Only the AI's own output and the reason are recorded, never the recording.
import { cors, readBody, sendBad, send } from './_lib/util.js';
import { overLimit } from './_lib/rateLimit.js';

const REASONS = new Set(['wrong', 'offensive', 'other']);

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (await overLimit(req, res, 'report')) return;
  const bRaw = await readBody(req).catch((e) => e);
  if (sendBad(res, bRaw)) return;
  const b = (bRaw instanceof Error ? null : bRaw) || {};
  const reason = REASONS.has(b.reason) ? b.reason : 'other';
  const feedback = String(b.feedback || '').slice(0, 1200);
  console.log('feedback report', JSON.stringify({ reason, platform: String(b.platform || '').slice(0, 10), feedback }));
  send(res, 200, { ok: true });
}
