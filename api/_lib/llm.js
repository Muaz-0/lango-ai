import { env, fetchWithTimeout } from './util.js';

// Analysis runs on open-weight models. Nebius Token Factory is tried first when a key
// is set, then Groq (free tier). Each provider has a list of models so a retired or busy
// model never takes the app down: we simply move on to the next one.
const GROQ_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
const NEBIUS_MODELS = ['openai/gpt-oss-120b', 'Qwen/Qwen3.8-27B', 'deepseek-ai/DeepSeek-V4.1-Flash-1017'];

function candidates() {
  const list = [];
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];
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

export async function chatJSON(messages, { maxTokens = 1800, temperature = 0.2, effort = 'low' } = {}) {
  const list = candidates();
  if (!list.length) throw new Error('No AI provider configured');

  const started = Date.now();
  let lastErr;
  // A provider that refuses the key or has no credit left is skipped for its other models too.
  const skip = new Set();
  for (const p of list) {
    if (Date.now() - started > 40000) break;
    if (skip.has(p.name)) continue;
    const reasoning = /gpt-oss|qwen3/i.test(p.model);
    const body = {
      model: p.model,
      messages,
      temperature,
      // Reasoning models spend tokens thinking before they answer.
      max_tokens: reasoning ? maxTokens + (effort === 'low' ? 2500 : 5000) : maxTokens,
      response_format: { type: 'json_object' },
    };
    if (reasoning && /gpt-oss/i.test(p.model)) body.reasoning_effort = effort;
    if (reasoning && p.name === 'groq') body.reasoning_format = 'hidden';
    try {
      const r = await fetchWithTimeout(p.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, 30000);
      if (!r.ok) {
        const t = await r.text();
        const err = new Error(`${p.name} ${p.model} ${r.status}: ${t.slice(0, 200)}`);
        err.code = `${p.name}_${r.status}`;
        if ([401, 402, 403].includes(r.status)) skip.add(p.name);
        throw err;
      }
      const data = await r.json();
      const content = (data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
      const json = extractJson(content);
      if (json) return { json, provider: p.name, model: p.model };
      throw new Error(`${p.name} ${p.model} returned no JSON`);
    } catch (e) {
      lastErr = e;
      if (!e.code) e.code = e.name === 'AbortError' ? 'timeout' : 'network';
      console.error('llm attempt failed:', e?.message);
    }
  }
  throw lastErr || new Error('All AI models failed');
}
