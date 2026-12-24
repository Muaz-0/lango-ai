import { env, fetchWithTimeout } from './util.js';

// Analysis runs on open-weight models. Nebius Token Factory is tried first when a key
// is set, then Groq (free tier). Each provider has a list of models so a retired or busy
// model never takes the app down: we simply move on to the next one.
// Each Groq model has its own free per-minute allowance, so a busy one hands over to the next.
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
const NEBIUS_MODELS = ['openai/gpt-oss-120b', 'Qwen/Qwen3.8-27B', 'deepseek-ai/DeepSeek-V4.1-Flash-1017'];

function candidates() {
  const list = [];
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];
  // Shelled AI's model API, when its key is set: an OpenAI-style chat endpoint at SHELLED_BASE_URL
  // (for example https://.../v1) with the model named in SHELLED_MODEL. It goes first, and the
  // others stay as backups.
  if (env('SHELLED_API_KEY') && env('SHELLED_BASE_URL')) {
    const base = env('SHELLED_BASE_URL').replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
    for (const model of uniq((env('SHELLED_MODEL') || 'default').split(','))) {
      list.push({ name: 'shelled', url: `${base}/chat/completions`, key: env('SHELLED_API_KEY'), model: model.trim() });
    }
  }
  if (env('NEBIUS_API_KEY')) {
    for (const model of uniq([process.env.NEBIUS_MODEL, ...NEBIUS_MODELS])) {
      list.push({ name: 'nebius', url: 'https://api.tokenfactory.nebius.com/v1/chat/completions', key: env('NEBIUS_API_KEY'), model });
    }
  }
  if (env('GROQ_API_KEY')) {
    for (const model of uniq([process.env.GROQ_MODEL, ...GROQ_MODELS])) {
      list.push({ name: 'groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: env('GROQ_API_KEY'), model });
    }
  }
  return list;
}

export function llmProvider() {
  const c = candidates()[0];
  return c ? { name: c.name, model: c.model } : null;
}

function extractJson(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch {}
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch {}
  }
  return null;
}

// budgetMs: how long all tries together may take (the server stops every request at 60 seconds).
export async function chatJSON(messages, { maxTokens = 1800, temperature = 0.2, effort = 'low', budgetMs = 52000, attemptMs = 30000 } = {}) {
  const list = candidates();
  if (!list.length) throw new Error('No AI provider configured');

  const started = Date.now();
  let lastErr;
  // A provider that refuses the key or has no credit left is skipped for its other models too.
  const skip = new Set();
  // When every model is at its per-minute limit, wait the few seconds the provider asks for and go again.
  for (let round = 0; round < 3; round++) {
    let wait = Infinity;
    for (const p of list) {
      // The server stops every request at 60 seconds: never start a call that cannot finish before then.
      const left = budgetMs - (Date.now() - started);
      if (left < 4000) break;
      if (skip.has(p.name)) continue;
      const reasoning = /gpt-oss|qwen3/i.test(p.model);
      const body = {
        model: p.model,
        messages,
        temperature,
        // Reasoning models spend tokens thinking before they answer (measured: under 1,500 at medium).
        max_tokens: reasoning ? maxTokens + (effort === 'low' ? 1500 : 3000) : maxTokens,
        response_format: { type: 'json_object' },
      };
      if (reasoning && /gpt-oss/i.test(p.model)) body.reasoning_effort = effort;
      if (reasoning && p.name === 'groq') body.reasoning_format = 'hidden';
      try {
        const r = await fetchWithTimeout(p.url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }, Math.min(p.name === 'shelled' ? 20000 : 30000, attemptMs, left));
        if (!r.ok) {
          const t = await r.text();
          const err = new Error(`${p.name} ${p.model} ${r.status}: ${t.slice(0, 200)}`);
          err.code = `${p.name}_${r.status}`;
          if ([401, 402, 403].includes(r.status)) skip.add(p.name);
          if (r.status === 429) wait = Math.min(wait, retryAfter(t, r.headers.get('retry-after')));
          throw err;
        }
        const data = await r.json();
        const content = (data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
        const json = extractJson(content);
        if (json) return { json, provider: p.name, model: p.model };
        throw new Error(`${p.name} ${p.model} returned no JSON`);
      } catch (e) {
        lastErr = e;
        // A new provider that times out or answers in the wrong shape is not asked again this request.
        if (p.name === 'shelled') skip.add(p.name);
        if (!e.code) e.code = e.name === 'AbortError' ? 'timeout' : 'network';
        console.error('llm attempt failed:', e?.message);
      }
    }
    if (!(wait <= 20) || Date.now() - started + wait * 1000 > budgetMs - 4000) break;
    await new Promise((r) => setTimeout(r, wait * 1000 + 300));
  }
  throw lastErr || new Error('All AI models failed');
}

/** Seconds until a rate limited model takes requests again ("Please try again in 1m2.5s"). */
function retryAfter(text, header) {
  // A daily allowance that ran out does not come back within this request.
  if (/per day|try again in \d+h/i.test(String(text))) return Infinity;
  const m = String(text).match(/try again in (?:(\d+)m)?([\d.]+)s/);
  if (m) return Number(m[1] || 0) * 60 + Number(m[2]);
  const h = Number(header);
  return Number.isFinite(h) && h > 0 ? h : 5;
}
