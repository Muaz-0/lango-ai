// The live conversation coach. Three steps, each one short model call:
//   level: a three question placement chat that ends with a CEFR level (A1 to C2)
//   chat:  one turn of conversation; the coach answers and gently fixes what was said
//   wrap:  a short summary at the end of a conversation
//   translate: one message into another language, so the learner can follow along
import { cors, readBody, send } from './_lib/util.js';
import { chatJSON } from './_lib/llm.js';
import { LANG_NAMES, VARIETIES } from './_lib/prompts.js';

const TARGETS = ['en', 'ar', 'fr', 'es', 'de'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const QUESTIONS = 3;

const cut = (v, n) => String(v ?? '').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, n);
// Long dashes read as machine writing in the app; keep replies plain.
const plain = (v, n = 600) => cut(v, n).replace(/\s*[\u2013\u2014\u2015]\s*/g, ', ').replace(/[\u2010\u2011]/g, '-');

function language(target, variety) {
  if (target !== 'ar') return LANG_NAMES[target];
  return VARIETIES[variety]?.name ? `Arabic (${VARIETIES[variety].name})` : 'Arabic';
}

function people(body) {
  const target = TARGETS.includes(body.target) ? body.target : 'en';
  const lang = TARGETS.includes(body.lang) ? body.lang : 'en';
  const variety = ['msa', 'egy', 'lev', 'gulf'].includes(body.variety) ? body.variety : 'msa';
  return {
    target,
    lang,
    variety,
    L: language(target, variety),
    // Explanations come in the app's language, the conversation in the practice language.
    E: LANG_NAMES[lang],
    coach: cut(body.coach, 20) || 'Maya',
    name: cut(body.name, 30),
  };
}

function levelPrompt(p, turns) {
  const done = turns.length >= QUESTIONS;
  const transcript = turns.map((t, i) => `Q${i + 1}: ${t.q}\nA${i + 1}: ${t.a || '(no answer)'}`).join('\n\n');
  const system = `You are ${p.coach}, a warm ${p.L} speaking coach inside the Lango app. You are running a short spoken placement check.
The learner's answers were transcribed from speech, so ignore punctuation and capital letters.
${done
    ? `Now place the learner on the CEFR scale from their answers: range of words, grammar control, sentence length and how well they answered.
Reply with JSON only:
{"done": true, "level": "A1|A2|B1|B2|C1|C2", "summary": "2 short sentences in ${p.E} about how they speak now, addressed to them as you", "strengths": ["1 or 2 short points in ${p.E}"], "focus": ["2 short things to work on, in ${p.E}"], "opener": "a friendly first line in ${p.L} to start a free conversation that suits this level, ending with an easy question"}`
    : `Ask the next placement question in ${p.L}. Make it a little harder if the last answer was strong, easier if it was weak or empty.
Questions are about everyday life, plans, opinions or past events. One question, at most 20 words, no lists.
Reply with JSON only: {"done": false, "question": "..."}`}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: transcript || '(no answers yet)' },
  ];
}

function chatPrompt(p, level, history) {
  const said = history[history.length - 1]?.text || '';
  const before = history.slice(0, -1).slice(-10)
    .map((m) => `${m.role === 'me' ? 'Learner' : p.coach}: ${m.text}`).join('\n');
  const system = `You are ${p.coach}, a warm, curious ${p.L} conversation partner and speaking coach in the Lango app.
The learner is around CEFR ${level}. Talk with them like a friend would, in ${p.L} at their level: short sentences for A1 and A2, natural speech for B2 and up.
Their words were transcribed from speech by a machine, so:
- Ignore punctuation, capital letters and spelling. Never correct those.
- A word that does not fit the context is often a word they said unclearly (for example "I went to the bitch" for "beach"). Treat it as a pronunciation slip, not a grammar mistake.
Reply with JSON only:
{
 "reply": "your answer in ${p.L}: react to what they said and keep the talk going with one question. 1 to 3 sentences, under 45 words. Never repeat a question you already asked.",
 "correction": null or {"said": "their exact words with the mistake, copied from what they said", "better": "the corrected words in ${p.L}", "why": "one short reason in ${p.E}"},
 "pronunciation": null or {"word": "the word they meant, in ${p.L}", "tip": "how to say it clearly, one short sentence in ${p.E}"},
 "phrase": null or {"better": "a more natural way to say one of their sentences in ${p.L}", "why": "one short reason in ${p.E}"}
}
Only give a correction for a real grammar or word choice mistake, the most important one (word order and verb forms come first). Casual everyday speech is fine.
Use "phrase" only when what they said is correct but sounds unnatural. Leave fields null when there is nothing useful to add.${p.target === 'ar' ? `\nWrite Arabic in Arabic script. ${VARIETIES[p.variety]?.name ? `Speak ${VARIETIES[p.variety].name}.` : ''}` : ''}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: `${before ? `Conversation so far:\n${before}\n\n` : ''}Learner just said: ${said}` },
  ];
}

function wrapPrompt(p, level, history) {
  const lines = history.slice(-24).map((m) => `${m.role === 'me' ? 'Learner' : p.coach}: ${m.text}`).join('\n');
  return [
    { role: 'system', content: `You are ${p.coach}, a ${p.L} speaking coach. The learner (around CEFR ${level}) just finished a spoken conversation with you, transcribed by a machine, so ignore punctuation and spelling.
Judge only the Learner's lines. Never praise or correct something only ${p.coach} said.
Never mention spelling or punctuation. A wrong word that sounds like the right one ("bitch" for "beach") is a pronunciation point.
Reply with JSON only, all text in ${p.E} except "practice":
{"summary": "2 short, encouraging sentences about how they did", "wins": ["up to 2 things they did well"], "next": ["up to 2 concrete things to practice next"], "practice": ["up to 3 useful ${p.L} phrases from this talk, written correctly"]}` },
    { role: 'user', content: lines || '(empty)' },
  ];
}

const list = (v, n, len = 160) => (Array.isArray(v) ? v : []).map((x) => plain(x, len)).filter(Boolean).slice(0, n);

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });

  try {
    const body = (await readBody(req).catch(() => ({}))) || {};
    const p = people(body);
    const level = LEVELS.includes(body.level) ? body.level : 'B1';
    const history = (Array.isArray(body.history) ? body.history : [])
      .map((m) => ({ role: m?.role === 'me' ? 'me' : 'coach', text: cut(m?.text, 600) }))
      .filter((m) => m.text)
      .slice(-30);

    if (body.mode === 'level') {
      const turns = (Array.isArray(body.turns) ? body.turns : []).slice(0, QUESTIONS)
        .map((t) => ({ q: cut(t?.q, 300), a: cut(t?.a, 800) }));
      const { json } = await chatJSON(levelPrompt(p, turns), { maxTokens: 500, temperature: 0.4 });
      if (turns.length >= QUESTIONS) {
        return send(res, 200, {
          done: true,
          level: LEVELS.includes(json.level) ? json.level : 'B1',
          summary: plain(json.summary, 400),
          strengths: list(json.strengths, 2),
          focus: list(json.focus, 2),
          opener: plain(json.opener, 300),
        });
      }
      const question = plain(json.question, 300);
      if (!question) throw new Error('no question');
      return send(res, 200, { done: false, question });
    }

    if (body.mode === 'chat') {
      if (!history.length || history[history.length - 1].role !== 'me') return send(res, 400, { error: 'Say something first.' });
      const { json } = await chatJSON(chatPrompt(p, level, history), { maxTokens: 450, temperature: 0.6 });
      const reply = plain(json.reply, 500);
      if (!reply) throw new Error('no reply');
      const said = history[history.length - 1].text.toLowerCase();
      const c = json.correction;
      // Only keep a correction that quotes what was really said and actually changes it.
      const correction = c && c.said && c.better && said.includes(cut(c.said, 200).toLowerCase().replace(/[.,!?]+$/, '')) && cut(c.said, 200) !== cut(c.better, 200)
        ? { said: plain(c.said, 200), better: plain(c.better, 200), why: plain(c.why, 200) }
        : null;
      const pr = json.pronunciation;
      const ph = json.phrase;
      return send(res, 200, {
        reply,
        correction,
        pronunciation: pr && pr.word && pr.tip ? { word: plain(pr.word, 60), tip: plain(pr.tip, 200) } : null,
        phrase: ph && ph.better && !correction ? { better: plain(ph.better, 250), why: plain(ph.why, 200) } : null,
      });
    }

    if (body.mode === 'translate') {
      const to = TARGETS.includes(body.to) ? body.to : 'en';
      const text = cut(body.text, 800);
      if (!text) return send(res, 400, { error: 'Nothing to translate.' });
      const { json } = await chatJSON([
        { role: 'system', content: `You translate short chat messages for a language learner. Translate the message into ${LANG_NAMES[to]}. Keep the meaning, tone and any names. Use simple, natural wording, and address the learner informally (tu in French, tú in Spanish, du in German). If it is already in ${LANG_NAMES[to]}, return it unchanged. Do not use long dashes. Reply as JSON: {"text": "..."}` },
        { role: 'user', content: text },
      ], { maxTokens: 400, temperature: 0.1 });
      const out = plain(json.text, 900);
      if (!out) throw new Error('no translation');
      return send(res, 200, { text: out, to });
    }

    if (body.mode === 'wrap') {
      if (history.filter((m) => m.role === 'me').length < 1) return send(res, 400, { error: 'Talk a little first.' });
      const { json } = await chatJSON(wrapPrompt(p, level, history), { maxTokens: 500, temperature: 0.3 });
      return send(res, 200, { summary: plain(json.summary, 400), wins: list(json.wins, 2), next: list(json.next, 2), practice: list(json.practice, 3, 200) });
    }

    return send(res, 400, { error: 'Unknown step.' });
  } catch (e) {
    console.error('agent failed', e?.code || '', e?.message);
    return send(res, 502, { error: 'The coach is busy. Please try again.', code: e?.code || 'unknown' });
  }
}
