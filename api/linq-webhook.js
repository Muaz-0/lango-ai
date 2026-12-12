// "Text your coach": people text a sentence to the Lango number over iMessage or SMS,
// Linq forwards it here, and we reply in the same chat with a correction.
import { cors, readBody, send, clean, fetchWithTimeout } from './_lib/util.js';
import { chatJSON } from './_lib/llm.js';
import { textCoachPrompt } from './_lib/prompts.js';

const LINQ = 'https://api.linqapp.com/api/partner/v3';
const seen = new Set();

const HELP = 'Hi, I am Lango, your English coach. Text me any sentence and I will correct it and show you a more natural way to say it. You can also ask me things like "difference between affect and effect". Record full conversations in the Lango AI app.';

async function reply(chatId, text) {
  const r = await fetchWithTimeout(`${LINQ}/chats/${encodeURIComponent(chatId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.LINQ_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ parts: [{ type: 'text', value: text }] }),
  }, 15000);
  if (!r.ok) console.error('linq send failed', r.status, (await r.text()).slice(0, 200));
}

export default async function handler(req, res) {
  cors(res);
  if (req.method !== 'POST') return send(res, 200, { ok: true, service: 'lango-text-coach' });

  const secret = process.env.LINQ_WEBHOOK_SECRET;
  const url = new URL(req.url, 'http://x');
  if (secret && url.searchParams.get('secret') !== secret) return send(res, 401, { error: 'unauthorized' });
  if (!process.env.LINQ_API_TOKEN) return send(res, 503, { error: 'Linq is not configured' });

  try {
    const evt = await readBody(req);
    if (evt.event_type !== 'message.received') return send(res, 200, { ignored: true });
    if (evt.event_id) {
      if (seen.has(evt.event_id)) return send(res, 200, { duplicate: true });
      seen.add(evt.event_id);
      if (seen.size > 500) seen.clear();
    }

    const d = evt.data || {};
    if (d.direction && d.direction !== 'inbound') return send(res, 200, { ignored: true });
    const chatId = d.chat?.id || d.chat_id;
    const parts = d.parts || d.message?.parts || [];
    const text = parts.filter((p) => p.type === 'text').map((p) => p.value).join(' ').trim();
    if (!chatId || !text) return send(res, 200, { ignored: true });

    let answer;
    if (/^(hi|hello|hey|help|start|\?)\W*$/i.test(text)) {
      answer = HELP;
    } else {
      try {
        const { json } = await chatJSON(textCoachPrompt(text), { maxTokens: 300, temperature: 0.4 });
        answer = clean(json.reply) || HELP;
      } catch {
        answer = 'Sorry, I could not check that one right now. Please try again in a minute.';
      }
    }
    await reply(chatId, answer.slice(0, 600));
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error(e);
    return send(res, 200, { ok: false });
  }
}
