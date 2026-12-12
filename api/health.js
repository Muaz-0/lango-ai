import { cors, send } from './_lib/util.js';
import { llmProvider } from './_lib/llm.js';

export default function handler(req, res) {
  cors(res);
  const p = llmProvider();
  send(res, 200, {
    ok: true,
    transcription: Boolean(process.env.GROQ_API_KEY),
    analysis: p ? { provider: p.name, model: p.model } : null,
    textCoach: Boolean(process.env.LINQ_API_TOKEN),
  });
}
