import { cors, send, env } from './_lib/util.js';
import { llmProvider } from './_lib/llm.js';
import { santaModel } from './_lib/santaModelRoute.js';

export default function handler(req, res) {
  // The Santa character model is handed out from here too (see _lib/santaModelRoute.js for why).
  if (req.query?.asset === 'santa') return santaModel(req, res);
  cors(res);
  const p = llmProvider();
  send(res, 200, {
    ok: true,
    transcription: Boolean(env('GROQ_API_KEY')),
    analysis: p ? { provider: p.name, model: p.model } : null,
    textCoach: Boolean(env('LINQ_API_TOKEN')),
  });
}
