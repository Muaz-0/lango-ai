// Shared helpers for the serverless API (works on Vercel and in scripts/dev-api.js).

/** Read a secret from the environment, stripping stray whitespace or line breaks. */
export function env(name) {
  return (process.env[name] || '').replace(/[\s\uFEFF]+/g, '');
}

// Browsers may call the API only from Lango's own pages: the page's own host (production and every
// Vercel preview serve the app and the API together), the live site, the deployment Vercel names in its
// environment, and a local dev server. The phone apps send no Origin header at all (CORS is a browser
// rule), so they are never affected. More sites can be added with ALLOWED_ORIGINS (comma separated).
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function originAllowed(origin, host = '') {
  if (!origin) return true;
  if (LOCAL_ORIGIN.test(origin)) return true;
  let h = '';
  try { h = new URL(origin).host; } catch { return false; }
  if (!origin.startsWith('https://') && !LOCAL_ORIGIN.test(origin)) return false;
  const own = ['lango-ai-alpha.vercel.app', host, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
  const extra = (process.env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  return own.some((o) => o && o === h) || extra.includes(origin);
}

/**
 * CORS headers for the caller's origin. Returns false for a browser page on another site, which the
 * handler then refuses with 403 (the browser would block the answer anyway; this also stops the work).
 */
export function cors(res, req) {
  const origin = String(req?.headers?.origin || '');
  res.setHeader('Vary', 'Origin');
  if (origin && !originAllowed(origin, String(req?.headers?.host || ''))) return false;
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Request-Id');
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id');
  return true;
}

/**
 * Ties a request to one log line: the app's request id (or a new one), the route, the HTTP status,
 * how long it took, and whatever the handler adds to `info` (sizes, provider, provider status).
 * Never put transcripts, recordings, keys or other personal content in `info`.
 */
export function trace(req, res, route) {
  const raw = String(req.headers?.['x-request-id'] || '');
  const rid = /^[A-Za-z0-9_-]{4,40}$/.test(raw) ? raw : Math.random().toString(36).slice(2, 10);
  const info = {};
  try { res.setHeader('X-Request-Id', rid); } catch {}
  res.__trace = { rid, route, started: Date.now(), info };
  return { rid, info };
}

/** A request body that is not valid JSON, or too large: the caller's mistake, answered with 400 or 413. */
export class BadRequest extends Error {
  constructor(message, status = 400, code = 'bad_json') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const BODY_MAX = 6 * 1024 * 1024;
const badJson = () => new BadRequest('The request was not valid JSON.');

export async function readBody(req) {
  // On Vercel, req.body is parsed on first use and throws when the JSON is broken.
  let body;
  try { body = req.body; } catch { throw badJson(); }
  if (body && typeof body === 'object') return body;
  if (typeof body === 'string') {
    if (!body.trim()) return {};
    try { return JSON.parse(body); } catch { throw badJson(); }
  }
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > BODY_MAX) throw new BadRequest('The request is too large.', 413, 'too_large');
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch { throw badJson(); }
}

/** Answers a BadRequest from readBody with its own status. Returns false for any other error. */
export function sendBad(res, e) {
  if (!(e instanceof BadRequest)) return false;
  send(res, e.status, { error: e.message, code: e.code });
  return true;
}

export function send(res, status, data) {
  res.statusCode = status;
  const t = res.__trace;
  if (t && !t.logged) {
    t.logged = true;
    const line = { rid: t.rid, route: t.route, status, ms: Date.now() - t.started, ...t.info };
    if (status >= 500) console.error(JSON.stringify(line));
    else console.log(JSON.stringify(line));
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

// The app never shows long dashes, so normalize anything a model returns.
export function clean(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\s*[\u2014\u2015]\s*/g, ', ')
    .replace(/[\u2010-\u2013\u2212]/g, '-')
    .replace(/\s*[\u2192\u21D2]\s*/g, ' to ')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchWithTimeout(url, options = {}, ms = 45000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}
