// Shared helpers for the serverless API (works on Vercel and in scripts/dev-api.js).

/** Read a secret from the environment, stripping stray whitespace or line breaks. */
export function env(name) {
  return (process.env[name] || '').replace(/[\s\uFEFF]+/g, '');
}

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

export function send(res, status, data) {
  res.statusCode = status;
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
