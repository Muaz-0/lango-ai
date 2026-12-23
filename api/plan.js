// The practice planning agent. It runs on Shelled AI (Shelled LLM workers) and works in steps,
// deciding for itself what comes next:
//   1. Planner: reads the learner's own recent results and picks the one thing to work on today.
//   2. Writer: writes a speaking task in the practiced language that needs that thing again and again,
//      plus three model sentences.
//   3. Reviewer: a separate call checks the model sentences. If it finds a problem, the writer
//      gets the problems back and tries again (once), and the reviewer checks the new version.
// Every step is recorded and returned, so the app shows what actually ran. If Shelled cannot be
// reached, a step falls back to the coach's usual models (Nebius, then Groq) and says so.
import { cors, readBody, sendBad, send, trace } from './_lib/util.js';
import { shelledText } from './_lib/shelled.js';
import { chatJSON } from './_lib/llm.js';
import { overLimit } from './_lib/rateLimit.js';

const NAMES = { en: 'English', ar: 'Arabic', fr: 'French', es: 'Spanish', de: 'German' };
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

function parse(text) {
  const t = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/g, '');
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch {}
  }
  return null;
}

// Vercel stops the function at 60 seconds. The whole plan (up to five steps) has to fit in this.
const BUDGET_MS = 54000;

/**
 * Asks Shelled first; if it fails or answers without JSON, asks the usual models. Both only get
 * the time left before `deadline`, so a slow step cannot make the whole plan fail at 60 seconds.
 */
async function ask(prompt, steps, name, deadline) {
  const started = Date.now();
  const left = () => deadline - Date.now();
  if (left() < 6000) throw new Error(`plan agent: no time left for ${name}`);
  try {
    // Leave at least 8 seconds for the fallback models.
    const r = await shelledText(prompt, { maxTokens: 500, ms: Math.max(3000, Math.min(25000, left() - 8000)) });
    const json = parse(r.text);
    if (!json) throw new Error('shelled: answer was not JSON');
    steps.push({ step: name, engine: 'shelled', model: r.model, ms: Date.now() - started });
    return json;
  } catch (e) {
    console.error('plan agent: shelled step failed', name, e?.message);
  }
  if (left() < 4000) throw new Error(`plan agent: no time left for ${name}`);
  const r = await chatJSON([{ role: 'user', content: prompt }], { maxTokens: 600, temperature: 0.3, budgetMs: left() - 1000 });
  steps.push({ step: name, engine: r.provider, model: r.model, ms: Date.now() - started });
  return r.json;
}

/** What the learner's results say, as short lines for the planner. */
function evidence(b) {
  const lines = [];
  for (const i of list(b.issues, 5)) {
    const ex = i.quote && i.fix ? ` (they said "${str(i.quote, 90)}", better: "${str(i.fix, 90)}")` : '';
    lines.push(`- Grammar: ${str(i.issue, 80)}, in ${Number(i.sessions) || 1} of their sessions${ex}`);
  }
  const fillers = list(b.fillers, 4).filter((f) => f && f.word).map((f) => `"${str(f.word, 20)}" x${Number(f.count) || 1}`);
  if (fillers.length) lines.push(`- Filler words: ${fillers.join(', ')}`);
  const sounds = list(b.sounds, 5).map((w) => str(w, 30)).filter(Boolean);
  if (sounds.length) lines.push(`- Words that were hard to pronounce: ${sounds.join(', ')}`);
  const sc = b.scores || {};
  const scores = ['grammar', 'vocabulary', 'fluency', 'clarity'].filter((k) => Number.isFinite(Number(sc[k]))).map((k) => `${k} ${Number(sc[k])}/10`);
  if (scores.length) lines.push(`- Recent average scores: ${scores.join(', ')}`);
  return lines.join('\n');
}

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  trace(req, res, 'plan');
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (await overLimit(req, res, 'plan')) return;
  const bRaw = await readBody(req).catch((e) => e);
  if (sendBad(res, bRaw)) return;
  const b = (bRaw instanceof Error ? null : bRaw) || {};
  const target = NAMES[b.target] ? b.target : 'en';
  const lang = NAMES[b.lang] ? b.lang : 'en';
  const language = NAMES[target];
  const ui = NAMES[lang];
  const facts = evidence(b);
  if (!facts) return send(res, 400, { error: 'Practice once first, then your coach can plan from your results.', code: 'no_results' });
  const level = str(b.level, 4);
  const steps = [];
  const deadline = Date.now() + BUDGET_MS;

  try {
    // 1. Planner
    const plan = await ask(
      `You are a speaking coach planning today's practice for someone learning ${language}${level ? ` (level ${level})` : ''}.
Their own recent results:
${facts}

Pick ONE focus that will help them most today. Prefer a mistake that came back in more than one session.
Reply with JSON only, no other text:
{"focus": "the focus in 2 to 5 words, in ${ui}",
 "why": "one short sentence in ${ui} that points to their own results",
 "pattern": "the correct form or habit to practice, in ${language}, under 12 words"}`,
      steps, 'plan', deadline);
    const focus = str(plan?.focus, 60);
    const why = str(plan?.why, 220);
    const pattern = str(plan?.pattern, 120);
    if (!focus || !pattern) throw new Error('planner gave no focus');

    // 2. Writer, 3. Reviewer, with one revision if the reviewer finds problems.
    const write = (problems) => ask(
      `Write a short speaking exercise in ${language} for a learner${level ? ` at level ${level}` : ''}.
Focus: ${focus}. They should use this correctly: ${pattern}
${problems ? `A reviewer found these problems in the last version. Fix them:\n${problems}\n` : ''}
Reply with JSON only, no other text:
{"task": "one question or prompt in ${language} they can answer out loud for about a minute, which naturally needs the focus several times. Under 30 words.",
 ${target !== lang ? `"meaning": "the task translated into ${ui}",\n ` : ''}"examples": ["three short, natural sentences in ${language} that use the focus correctly"]}`,
      steps, problems ? 'revise' : 'write', deadline);
    const review = (d) => ask(
      `You are checking an exercise for a learner of ${language}. Focus: ${pattern}
Task: ${str(d.task, 300)}
Example sentences:
${list(d.examples, 3).map((e, i) => `${i + 1}. ${str(e, 200)}`).join('\n')}

Is every example natural, grammatically correct ${language}, and does each one use the focus? Is the task clear?
Reply with JSON only, no other text: {"ok": true or false, "problems": ["each problem in one short line"]}`,
      steps, 'check', deadline);

    let draft = await write('');
    let verdict = await review(draft);
    let revised = false;
    // A revision needs two more steps: only when there is time for both.
    if (verdict?.ok === false && list(verdict.problems, 4).length && deadline - Date.now() > 20000) {
      draft = await write(list(verdict.problems, 4).map((p) => `- ${str(p, 160)}`).join('\n'));
      verdict = await review(draft);
      revised = true;
    }
    const task = str(draft?.task, 300);
    const examples = list(draft?.examples, 3).map((e) => str(e, 200)).filter(Boolean);
    if (!task || !examples.length) throw new Error('writer gave no task');

    const engines = [...new Set(steps.map((s) => s.engine))];
    send(res, 200, {
      focus,
      why,
      pattern,
      task,
      meaning: target !== lang ? str(draft?.meaning, 300) : '',
      examples,
      checked: verdict?.ok !== false,
      revised,
      steps,
      engine: engines.length === 1 ? engines[0] : engines.join('+'),
      target,
      at: Date.now(),
    });
  } catch (e) {
    console.error('plan agent failed', e?.message, JSON.stringify(steps));
    send(res, 502, { error: 'Your coach could not make a plan right now. Please try again in a minute.', code: 'plan_failed' });
  }
}
