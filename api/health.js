import { cors, send, env } from './_lib/util.js';
import { llmProvider } from './_lib/llm.js';
import { voiceReady } from './_lib/voiceprint.js';

export default function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  const p = llmProvider();
  send(res, 200, {
    ok: true,
    transcription: Boolean(env('GROQ_API_KEY')),
    analysis: p ? { provider: p.name, model: p.model } : null,
    textCoach: Boolean(env('LINQ_API_TOKEN')),
    voiceId: voiceReady(),
  });
}
