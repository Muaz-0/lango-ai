import { fetchWithTimeout } from './util.js';

// Analysis runs on open models. Nebius Token Factory is used when a key is set,
// otherwise Groq (free tier). Both expose an OpenAI compatible API.
export function llmProvider() {
  if (process.env.NEBIUS_API_KEY) {
    return {
      name: 'nebius',
      url: 'https://api.tokenfactory.nebius.com/v1/chat/completions',
      key: process.env.NEBIUS_API_KEY,
      model: process.env.NEBIUS_MODEL || 'meta-llama/Llama-3.3-70B-Instruct',
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      name: 'groq',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      key: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    };
  }
  return null;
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

export async function chatJSON(messages, { maxTokens = 1800, temperature = 0.2 } = {}) {
  const p = llmProvider();
  if (!p) throw new Error('No AI provider configured');

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const body = {
        model: p.model,
        messages,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      };
      const r = await fetchWithTimeout(p.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, 40000);
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`${p.name} ${r.status}: ${t.slice(0, 200)}`);
      }
      const data = await r.json();
      const json = extractJson(data?.choices?.[0]?.message?.content);
      if (json) return { json, provider: p.name, model: p.model };
      throw new Error('Model did not return JSON');
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}
