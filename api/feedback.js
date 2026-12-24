// Feedback from the app, emailed to the team. The address lives only in the FEEDBACK_EMAIL
// setting on the server, never in the app or this public repo.
import { cors, env, readBody, sendBad, send } from './_lib/util.js';
import { overLimit } from './_lib/rateLimit.js';

const KINDS = { idea: 'Idea', problem: 'Problem', praise: 'Praise', rating: 'Rating' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const recent = new Map(); // ip -> timestamps, best effort per instance

function limited(ip) {
  const now = Date.now();
  const list = (recent.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  recent.set(ip, list);
  return list.length > 5;
}

const cut = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F]/g, '').trim().slice(0, n);

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  const bRaw = await readBody(req).catch((e) => e);
  if (sendBad(res, bRaw)) return;
  const b = (bRaw instanceof Error ? null : bRaw) || {};
  // New-learner notices have their own limit, so they never use up anyone's feedback allowance.
  if (await overLimit(req, res, b.kind === 'joined' ? 'joined' : 'feedback')) return;
  if (b.kind === 'joined') return newLearner(b, req, res);
  const message = cut(b.message, 2000);
  // A star rating (1 to 5) may come without a note; everything else needs a few words.
  const rating = Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5 ? b.rating : 0;
  if (b.kind === 'rating' ? !rating : message.length < 3) return send(res, 400, { error: 'Please write a few words first.' });
  const email = cut(b.email, 120);
  const replyTo = EMAIL_RE.test(email) ? email : '';
  const kind = KINDS[b.kind] || 'Feedback';
  const name = cut(b.name, 30);
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (limited(ip)) return send(res, 429, { error: 'Thanks! You have sent a lot just now. Please try again in a few minutes.' });

  const text = [
    `${kind} from ${name || 'a Lango user'}`,
    ...(rating ? ['', `Rating: ${'*'.repeat(rating)} (${rating} of 5)`] : []),
    '',
    message || '(no note)',
    '',
    '---',
    `Reply to: ${replyTo || 'not given'}`,
    `Device: ${cut(b.platform, 10) || '?'}, app version ${cut(b.version, 12) || '?'}, ${Number(b.sessions) || 0} sessions, language ${({ ar: 'Arabic', fr: 'French', es: 'Spanish', de: 'German' })[b.lang] || 'English'}`,
    `Sent: ${new Date().toISOString()}`,
  ].join('\n');

  const to = env('FEEDBACK_EMAIL');
  const key = env('RESEND_API_KEY');
  if (!to || !key) {
    // Not set up yet: keep it in the server log so nothing is lost.
    console.log('feedback (email not configured)', JSON.stringify({ kind, rating, name, replyTo: Boolean(replyTo), message }));
    return send(res, 200, { ok: true, emailed: false });
  }

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: (process.env.FEEDBACK_FROM || '').trim() || 'Lango AI Feedback <onboarding@resend.dev>',
        to: [to],
        subject: `Lango feedback: ${rating ? `${rating}/5 rating` : kind}${name ? ` from ${name}` : ''}`,
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    if (!r.ok) {
      console.error('feedback email failed', r.status, (await r.text()).slice(0, 300));
      console.log('feedback (kept in log)', JSON.stringify({ kind, rating, name, message }));
      return send(res, 502, { error: 'Could not send it right now. Please try again in a minute.' });
    }
    return send(res, 200, { ok: true, emailed: true });
  } catch (e) {
    console.error('feedback email error', e?.message);
    return send(res, 502, { error: 'Could not send it right now. Please try again in a minute.' });
  }
}

const LANG_NAMES = { en: 'English', ar: 'Arabic', fr: 'French', es: 'Spanish', de: 'German' };
const langName = (v) => LANG_NAMES[v] || '';

/** Who hears about new learners: NOTIFY_EMAILS (comma separated), otherwise the feedback address. */
function teamAddresses() {
  const list = String(env('NOTIFY_EMAILS') || '').split(/[\s,;]+/).filter((a) => EMAIL_RE.test(a)).slice(0, 5);
  if (list.length) return list;
  const one = env('FEEDBACK_EMAIL');
  return one ? [one] : [];
}

/**
 * Someone finished setting up Lango (the app sends this once, after they tap to start).
 * Emails the team the first name they chose, their languages, phone or browser and country.
 * Nothing is stored, and the name is never written to the server log.
 */
const joinedRecent = new Map(); // ip -> timestamps, separate from feedback

async function newLearner(b, req, res) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const seen = (joinedRecent.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  seen.push(now);
  joinedRecent.set(ip, seen);
  // Many phones can share one address (a class on one Wi-Fi), so this is generous.
  if (seen.length > 20) return send(res, 429, { ok: false, emailed: false });
  const name = cut(b.name, 30) || 'Someone';
  const country = cut(req.headers['x-vercel-ip-country'], 4);
  const platform = { ios: 'iPhone app', android: 'Android app', web: 'Website' }[cut(b.platform, 10)] || 'Unknown';
  const text = [
    `${name} just started using Lango AI.`,
    '',
    `Learning: ${langName(b.target) || 'English'}`,
    `Native language: ${langName(b.native) || 'not chosen'}`,
    `App language: ${langName(b.lang) || 'English'}`,
    `Opened on: ${platform}${country ? `, country ${country}` : ''}`,
    `Time: ${new Date().toISOString()}`,
  ].join('\n');

  const to = teamAddresses();
  const key = env('RESEND_API_KEY');
  if (!to.length || !key) {
    console.log('new learner (email not configured)', platform, country || '?');
    return send(res, 200, { ok: true, emailed: false });
  }
  // One email per address: Resend's free test sender (onboarding@resend.dev) only delivers to the
  // Resend account's own address, so a shared request would fail for everyone. With a verified domain
  // in FEEDBACK_FROM every address gets it.
  const from = (process.env.FEEDBACK_FROM || '').trim() || 'Lango AI <onboarding@resend.dev>';
  const results = await Promise.all(to.map(async (address) => {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [address], subject: `New Lango learner: ${name}`, text }),
        signal: AbortSignal.timeout(10000),
      });
      // Only the status: Resend's error text can contain an email address.
      if (!r.ok) console.error('new learner email failed', r.status);
      return r.ok;
    } catch (e) {
      console.error('new learner email error', e?.name || 'error');
      return false;
    }
  }));
  const sent = results.filter(Boolean).length;
  return send(res, sent ? 200 : 502, { ok: sent > 0, emailed: sent, of: to.length });
}
