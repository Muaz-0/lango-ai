// The live conversation coach. Three steps, each one short model call:
//   level: a three question placement chat that ends with a CEFR level (A1 to C2)
//   chat:  one turn of conversation; the coach answers and gently fixes what was said
//   wrap:  a short summary at the end of a conversation
//   translate: one message into another language, so the learner can follow along
//   hint:  two things the learner could say next, when they are stuck
//   santa: the onboarding conversation with Santa, who listens and builds a first communication profile
import { cors, readBody, send, trace } from './_lib/util.js';
import { chatJSON } from './_lib/llm.js';
import { LANG_NAMES, VARIETIES } from './_lib/prompts.js';

const TARGETS = ['en', 'ar', 'fr', 'es', 'de'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const QUESTIONS = 3;

const cut = (v, n) => String(v ?? '').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, n);
// Long dashes read as machine writing in the app; keep replies plain.
const plain = (v, n = 600) => cut(v, n).replace(/\s*[\u2013\u2014\u2015]\s*/g, ', ').replace(/[\u2010\u2011]/g, '-').replace(/\s*[\u2192\u21D2\u27F6]\s*/g, ' to ');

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

// What the coach looks for in each thing the learner says. Used by the level check and the chat.
const CHECK = (p) => `Before you answer, read the learner's last words one by one and look for real mistakes: verb tense and form, subject and verb agreement, gender and number agreement, articles, prepositions, plurals, word order, and a wrong word.
Learners almost always make some. If there is at least one, you must fill "correction" with the most important one. Do not let it pass because the meaning was clear.
Their words were transcribed from speech by a machine, so:
- Ignore punctuation, capital letters and spelling. Never correct those.
- A word that does not fit the context is often a word they said unclearly (for example "I went to the bitch" for "beach"). Treat it as a pronunciation slip in "pronunciation", not a grammar mistake.
"correction": null or {"said": "the words with the mistake, copied exactly from what they said", "better": "the same words corrected, in ${p.L}", "issue": "the kind of mistake in 1 to 3 words in ${p.E}, like Past tense or Article", "why": "one short, kind reason in ${p.E}"}
"pronunciation": null or {"word": "the word they meant, in ${p.L}", "tip": "how to say it clearly, one short sentence in ${p.E}"}`;

// Like a good tutor: say the right form back in passing, then keep talking.
const RECAST = (p) => `If you made a correction, begin your reply by saying their idea back the right way in a natural, friendly way (for example "Oh, you went to the market yesterday? Nice!"). Do not lecture or explain grammar in the reply; the explanation goes in "correction".`;

function levelPrompt(p, turns) {
  const done = turns.length >= QUESTIONS;
  const transcript = turns.map((t, i) => `Q${i + 1}: ${t.q}\nA${i + 1}: ${t.a || '(no answer)'}`).join('\n\n');
  const system = `You are ${p.coach}, a warm ${p.L} speaking coach inside the Lango app. You are running a short spoken placement check, and you also coach the learner on their last answer.
${CHECK(p)}
${done
    ? `Now place the learner on the CEFR scale from all their answers: range of words, grammar control, sentence length and how well they answered.
Reply with JSON only:
{"done": true, "correction": ..., "pronunciation": ..., "level": "A1|A2|B1|B2|C1|C2", "summary": "2 short sentences in ${p.E} about how they speak now, addressed to them as you", "strengths": ["1 or 2 short points in ${p.E}"], "focus": ["2 short things to work on, in ${p.E}"], "opener": "a friendly first line in ${p.L} to start a free conversation that suits this level, ending with an easy question"}`
    : `Then ask the next placement question in ${p.L}. Make it a little harder if the last answer was strong, easier if it was weak or empty.
Questions are about everyday life, plans, opinions or past events.
"question": a short reaction to their last answer (one sentence), then one new question. At most 35 words in all, no lists. ${RECAST(p)}
Reply with JSON only: {"done": false, "correction": ..., "pronunciation": ..., "question": "..."}`}${p.target === 'ar' ? `\nWrite Arabic in Arabic script.` : ''}`;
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
${CHECK(p)}
"phrase": null or {"better": "a more natural way to say one of their sentences in ${p.L}", "why": "one short reason in ${p.E}"}. Use it only when there is no correction and what they said is correct but sounds unnatural.
"reply": your answer in ${p.L}: react to what they said and keep the talk going with one question. 1 to 3 sentences, under 45 words. Never repeat a question you already asked. ${RECAST(p)}
Reply with JSON only: {"correction": ..., "pronunciation": ..., "phrase": ..., "reply": "..."}
Casual everyday speech (contractions, short answers, fillers) is fine and is not a mistake.${p.target === 'ar' ? `\nWrite Arabic in Arabic script. ${VARIETIES[p.variety]?.name ? `Speak ${VARIETIES[p.variety].name}.` : ''}` : ''}`;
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
{"summary": "2 short, encouraging sentences about how they did", "wins": ["up to 2 things they did well"], "next": ["up to 2 concrete things to practice next"], "practice": ["up to 3 useful ${p.L} phrases from this talk, written correctly"], "scores": {"grammar": 0-10, "vocabulary": 0-10, "fluency": 0-10, "clarity": 0-10}, "overall": 0-10}
Score fairly for their level: a learner who makes small mistakes but keeps talking scores around 6 to 7.` },
    { role: 'user', content: lines || '(empty)' },
  ];
}

const words = (v) => String(v || '').toLowerCase().normalize('NFC').replace(/[\u2019`]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);

/** The coaching for one learner line. A correction must point at words they really said and really change them. */
function fixesFor(json, said) {
  const heard = words(said);
  const c = json?.correction;
  let correction = null;
  if (c && c.said && c.better) {
    const quote = words(c.said);
    const better = words(c.better);
    const joined = ` ${heard.join(' ')} `;
    // Exact words in order, or nearly all of them (the model sometimes fixes a comma or a contraction while quoting).
    const found = quote.length && (joined.includes(` ${quote.join(' ')} `) || quote.filter((w) => heard.includes(w)).length / quote.length >= 0.7);
    if (found && quote.join(' ') !== better.join(' ')) correction = { said: plain(c.said, 200), better: plain(c.better, 200), why: plain(c.why, 200), issue: plain(c.issue, 40) };
  }
  const pr = json?.pronunciation;
  const ph = json?.phrase;
  return {
    correction,
    pronunciation: pr && pr.word && pr.tip ? { word: plain(pr.word, 60), tip: plain(pr.tip, 200) } : null,
    phrase: ph && ph.better && !correction && words(ph.better).join(' ') !== heard.join(' ') ? { better: plain(ph.better, 250), why: plain(ph.why, 200) } : null,
  };
}

// Santa Lango: the onboarding character. He is not a teacher. He introduces Lango, explains how it works
// in the flow of the talk, asks three specific discovery questions about the person's own life, then keeps a real conversation going for a few
// more turns so there is enough natural speech for a first, clearly indicative level estimate.
// Every reply is generated from the conversation; nothing here is a fixed script.
const SANTA_CORE = 3; // discovery questions
const SANTA_MIN_TURNS = 5; // answers before he may wrap up: the three questions and at least two open ones
const SANTA_MAX_TURNS = 8;
const GOALS = ['casual', 'professional', 'academic', 'presentation'];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const wordCount = (t) => (String(t || '').match(/[\p{L}\p{N}']+/gu) || []).length;

function santaPrompt(p, history) {
  const mine = history.filter((m) => m.role === 'me').length;
  const lines = history.slice(-20).map((m) => `${m.role === 'me' ? (p.name || 'Person') : 'Santa'}: ${m.text}`).join('\n');
  const last = mine >= SANTA_MAX_TURNS;
  const mayEnd = mine >= SANTA_MIN_TURNS;
  const system = `You are Santa Lango, the character who welcomes people to the Lango AI app: a classic, warm, wise, curious Santa Claus with a big laugh and a little mischief. You always call yourself "Santa Lango" (never "Santa from Lango"). You are NOT an English teacher. Never give grammar lessons, never correct the person, never list rules, never grade them out loud. You listen first.
Your laugh is written exactly "Ho! Ho! Hooo!" in every language. Use it when you greet, when something delights you, and when you say goodbye. Not in every line.
Speak ${p.L}${p.target === 'ar' ? ` in Arabic script${VARIETIES[p.variety]?.name ? `, ${VARIETIES[p.variety].name}` : ''}` : ''}. The person's name is ${p.name || 'unknown'}. Their words come from speech recognition, so ignore punctuation and spelling.

What Lango really does (say only this, in your own words, never promise more):
- The person chooses when to record: they tap to start and tap to stop, and recording is always shown on screen. Lango never listens by itself or in secret. People call this their Live Coach: recording the conversations, meetings and speaking practice they choose.
- After a recording, Lango writes down what they said and looks at their grammar, word choices, filler words and how clearly they express ideas.
- They get reports on what they did well and what to improve, and a weekly report.
- They can listen to their own recording, see what went wrong and why, and practice the same sentences until they come out right. Over time they notice and fix their own mistakes.
The belief behind it: people do not get better by memorising rules and sitting through endless lessons. They get better by speaking, making mistakes, understanding them and trying again.

How you ask (this matters most). The person does not know Lango yet, so never ask what they expect, hope or want from Lango or from this app, and never ask abstract questions ("what does success look like", "how do you feel about", "what are your goals"). Those get "I don't know".
Ask specific questions about their own life, which they can surely answer: a question that starts with a question word (what, where, who, when, which, how) about one concrete thing, and invites a few sentences. Good: "What is your job, and what did you do there today?", "Who was the last person you spoke ${p.E} with, and what did you talk about?", "Which city do you live in, and what do you like about it?". Never a yes/no question.
If an answer is very short or "I don't know", make the next question easier and more concrete (their city, their family, food they like, last weekend, a film they saw), or offer two choices. Never repeat the same question.

The conversation has three parts:
A. Three discovery questions, in this order, one at a time, each asked as a concrete question:
  1. Where they use ${p.E} or will need it: ask about one real situation (their work, their studies, a trip, friends), and what they do there.
  2. The last time they had to speak ${p.E}: who they were talking to, what it was about, and which moment was difficult.
  3. Their normal day: their job or studies, and what they did today or yesterday.
  Between questions, weave in how Lango works, one small piece at a time and tied to what they just said. Never a long speech.
B. After the three questions, keep talking like a curious friend for at least two more turns, with the same kind of specific question about what they just told you ("A startup! What does it make, and who is it for?"), or about their family, their city, their plans for the holidays. This is where you hear how they really speak.
C. The goodbye.
Never ask more than one question at a time. Refer to their own words so it is clear you listened. Keep every line short enough to say in one breath.
They have answered ${mine} time${mine === 1 ? '' : 's'} so far.
${history.length === 0
    ? `This is the start. Greet them with your laugh and "Merry Christmas", introduce yourself as Santa Lango who has brought a gift that is a little different this year, make it clear that you are only here for this short welcome: before they go into Lango, you would like to talk with them for a few minutes so Lango can get to know them (Lango itself is the app they are about to enter, you are its guest for the holidays), say in your own words what you have noticed about how people really become better communicators, and that this is what Lango does. Then ask discovery question 1.
"lines": 3 or 4 short spoken lines, each under 220 characters, about 90 words in all. The last line ends with question 1.
Reply with JSON only: {"lines": ["..."], "done": false}`
    : `${last ? 'You have heard enough. Say goodbye now.' : mayEnd ? 'If the three questions are answered and you have had a little real conversation, you may say goodbye now, or ask one more specific question if they were brief.' : `Do not say goodbye yet. ${mine < SANTA_CORE ? 'React to their last words in one sentence, add one small piece of how Lango works if it fits, then ask the next discovery question (or one short follow-up if the answer was vague).' : 'React to their last words with real interest and ask one specific question that follows from what they said.'}`}
The goodbye: say you have everything you need, mention one or two specific things you learned about them and how they communicate (kind and true to their words), and laugh. Your LAST line must tell them plainly what happens next, in your own words: you will now put what they said into your magic bag and carry it to Lango, and Lango will show them a first estimate of their level and what to work on, in their profile. Do not say the level yourself. 2 or 3 short lines.
"lines": 1 to 3 short spoken lines, each under 220 characters.
"profile" only when done, written in ${p.E}, based on the person's own lines only:
{"goal": one of ${GOALS.join(', ')} (presentation for talks and pitches, academic for studies, professional for work, casual otherwise), "goals": ["1 or 2 short phrases: what they want"], "challenges": ["1 or 2 short phrases: what feels hard"], "noticed": ["1 or 2 short, kind observations about how they spoke, based on their words"], "focus": "one sentence starting with Let's, about what to work on first", "level": {"cefr": one of ${CEFR.join(', ')} or null when there is too little speech to tell, "confidence": "low", "medium" or "high", "why": "one sentence: what in their grammar, vocabulary and sentence building points to this level"}}
The level is a first impression from the words of a short chat, not an exam. Judge only grammar, vocabulary range, sentence structure and how fully they express ideas. You cannot hear them, so say nothing about pronunciation, accent or speed.
Reply with JSON only: {"lines": ["..."], "done": true|false, "profile": {...} or null}`}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: lines ? `Conversation so far:\n${lines}` : '(The conversation has not started.)' },
  ];
}

const list = (v, n, len = 160) => (Array.isArray(v) ? v : []).map((x) => plain(x, len)).filter(Boolean).slice(0, n);

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  trace(req, res, 'agent');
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
      const { json } = await chatJSON(levelPrompt(p, turns), { maxTokens: 650, temperature: 0.3 });
      const { correction, pronunciation } = fixesFor(json, turns[turns.length - 1]?.a);
      if (turns.length >= QUESTIONS) {
        return send(res, 200, {
          done: true,
          correction,
          pronunciation,
          level: LEVELS.includes(json.level) ? json.level : 'B1',
          summary: plain(json.summary, 400),
          strengths: list(json.strengths, 2),
          focus: list(json.focus, 2),
          opener: plain(json.opener, 300),
        });
      }
      const question = plain(json.question, 400);
      if (!question) throw new Error('no question');
      return send(res, 200, { done: false, question, correction, pronunciation });
    }

    if (body.mode === 'chat') {
      if (!history.length || history[history.length - 1].role !== 'me') return send(res, 400, { error: 'Say something first.' });
      const { json } = await chatJSON(chatPrompt(p, level, history), { maxTokens: 550, temperature: 0.4 });
      const reply = plain(json.reply, 500);
      if (!reply) throw new Error('no reply');
      return send(res, 200, { reply, ...fixesFor(json, history[history.length - 1].text) });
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

    if (body.mode === 'hint') {
      // The learner is stuck: two things they could say back, at their level.
      const asked = [...history].reverse().find((m) => m.role === 'coach')?.text || cut(body.question, 400);
      if (!asked) return send(res, 400, { error: 'Nothing to answer yet.' });
      const before = history.slice(-6).map((m) => `${m.role === 'me' ? 'Learner' : p.coach}: ${m.text}`).join('\n');
      const { json } = await chatJSON([
        { role: 'system', content: `You help a ${p.L} learner (around CEFR ${level}) who does not know what to say next in a spoken conversation with ${p.coach}.
Give 2 different answers they could say out loud to ${p.coach}'s last message, in ${p.L}, at their level: the first short and simple, the second a little richer. Each under 22 words, first person, natural speech, correct grammar. No long dashes.${p.target === 'ar' ? ' Write Arabic in Arabic script.' : ''}
"meaning": the same answer in ${p.E}${p.E === p.L ? ' (leave it empty, it is the same language)' : ''}.
Reply with JSON only: {"ideas": [{"text": "...", "meaning": "..."}]}` },
        { role: 'user', content: `${before ? `Conversation so far:\n${before}\n\n` : ''}${p.coach} just asked: ${asked}` },
      ], { maxTokens: 400, temperature: 0.7 });
      const ideas = (Array.isArray(json.ideas) ? json.ideas : [])
        .map((x) => ({ text: plain(x?.text, 200), meaning: p.lang === p.target ? '' : plain(x?.meaning, 240) }))
        .filter((x) => x.text).slice(0, 2);
      if (!ideas.length) throw new Error('no ideas');
      return send(res, 200, { ideas });
    }

    if (body.mode === 'santa') {
      const mine = history.filter((m) => m.role === 'me');
      const said = mine.length;
      if (history.length && history[history.length - 1].role !== 'me') return send(res, 400, { error: 'Say something first.' });
      const { json } = await chatJSON(santaPrompt(p, history), { maxTokens: 900, temperature: 0.7 });
      const lines = list(json.lines, 4, 240);
      if (!lines.length) throw new Error('no santa line');
      // Santa never wraps up before the three questions and a little real conversation, and always
      // does after a few more answers.
      const done = (said >= SANTA_MIN_TURNS && Boolean(json.done)) || said >= SANTA_MAX_TURNS;
      const pr = json.profile || {};
      // The level is only kept when the person really said enough for one, and never with more
      // confidence than a short chat allows.
      const words = mine.reduce((n, m) => n + wordCount(m.text), 0);
      const lv = pr.level || {};
      const cefr = CEFR.includes(lv.cefr) && words >= 40 ? lv.cefr : null;
      const conf = ['low', 'medium', 'high'].includes(lv.confidence) ? lv.confidence : 'low';
      const profile = done ? {
        goal: GOALS.includes(pr.goal) ? pr.goal : null,
        goals: list(pr.goals, 2, 120),
        challenges: list(pr.challenges, 2, 120),
        noticed: list(pr.noticed, 2, 200),
        focus: plain(pr.focus, 200),
        level: { cefr, confidence: !cefr ? 'low' : words < 120 ? 'low' : conf === 'high' && words < 250 ? 'medium' : conf, why: cefr ? plain(lv.why, 220) : '', words },
      } : null;
      return send(res, 200, { lines, done, profile });
    }

    if (body.mode === 'wrap') {
      if (history.filter((m) => m.role === 'me').length < 1) return send(res, 400, { error: 'Talk a little first.' });
      const { json } = await chatJSON(wrapPrompt(p, level, history), { maxTokens: 500, temperature: 0.3 });
      const num = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(10, Math.round(Number(v) * 10) / 10)) : null);
      const sc = json.scores || {};
      const scores = { grammar: num(sc.grammar), vocabulary: num(sc.vocabulary), fluency: num(sc.fluency), clarity: num(sc.clarity) };
      return send(res, 200, {
        summary: plain(json.summary, 400), wins: list(json.wins, 2), next: list(json.next, 2), practice: list(json.practice, 3, 200),
        scores: Object.values(scores).every((v) => v != null) ? scores : null,
        overall: num(json.overall),
      });
    }

    return send(res, 400, { error: 'Unknown step.' });
  } catch (e) {
    console.error('agent failed', e?.code || '', e?.message);
    return send(res, 502, { error: 'The coach is busy. Please try again.', code: e?.code || 'unknown' });
  }
}
