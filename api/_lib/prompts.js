export const CONTEXTS = {
  casual: 'a casual conversation with friends. Relaxed spoken English and contractions are fine. Only flag real errors.',
  professional: 'a professional or workplace conversation (meetings, interviews, calls). Expect clear, polite, precise English.',
  academic: 'an academic setting (class discussion, seminar, viva). Expect precise vocabulary and well formed sentences.',
  presentation: 'a presentation or pitch. Expect confident, structured, concise delivery with few fillers.',
};

// Learners who use the app in Arabic get explanations in Arabic. What they should say stays in English.
const ARABIC_NOTE = `
Language of your feedback: the learner reads the app in Arabic.
- Write "summary", "issue", "explanation", "tip", every item in "strengths", and "nextStep" in clear, simple Modern Standard Arabic, addressed to the learner as "you" (أنت).
- Keep "quote", "fix", "better", "word" and "improved" in English, exactly as English the learner should say.
- When you mention an English word or phrase inside Arabic text, keep it in English inside single quotes, for example: استخدم 'went' بدلاً من 'go'.
- Use Western digits (0-9). Never use the long dash character in either language.`;

export function analysisPrompt({ transcript, context, segments, source, lang = 'en' }) {
  const ctx = CONTEXTS[context] || CONTEXTS.casual;
  const lowConf = (segments || [])
    .filter((s) => typeof s.confidence === 'number' && s.confidence < 0.6)
    .slice(0, 8)
    .map((s) => `[${s.start}s] "${s.text}" (confidence ${s.confidence})`)
    .join('\n');
  const timed = (segments || []).slice(0, 80).map((s) => `[${s.start}s] ${s.text}`).join('\n');

  const system = `You are Lango, a warm, sharp English speaking coach for non native speakers.
You analyze a transcript of the learner's own speech and return ONLY a JSON object.
Rules:
- Spoken English is not written English. Do not flag normal spoken patterns, sentence fragments that are natural in speech, or missing punctuation.
- Be specific and kind. Every correction must quote the learner's exact words.
- Never use the long dash character. Use commas or periods instead.
- Keep each field short: issue under 12 words, explanation under 20 words.
- If there is nothing to flag in a category, return an empty array. Never invent mistakes.
- Do not count filler words (um, uh, like, you know). The app counts those itself.${lang === 'ar' ? ARABIC_NOTE : ''}`;

  // In Arabic mode every explanation field says so right where the model writes it.
  const ar = lang === 'ar';
  const A = ar ? ' (write this in Arabic)' : '';
  const E = ar ? ' (English)' : '';
  const user = `Context: ${ctx}
Input type: ${source === 'text' ? 'typed text (skip pronunciation entirely, return [])' : 'speech transcribed by Whisper'}

Transcript:
"""${transcript.slice(0, 6000)}"""
${timed ? `\nTimed segments:\n${timed}` : ''}
${lowConf ? `\nSegments the speech model was unsure about (often a sign of unclear pronunciation):\n${lowConf}` : ''}

Return JSON with exactly these keys:
{
  "scores": { "grammar": 0-10, "vocabulary": 0-10, "fluency": 0-10, "clarity": 0-10 },
  "overall": 0-10 (one decimal),
  "level": "A1" | "A2" | "B1" | "B2" | "C1" | "C2",
  "summary": "two short sentences about how they did, addressed to them as 'you'${A}",
  "grammar": [ { "quote": "exact words${E}", "issue": "what is wrong${A}", "fix": "corrected version${E}", "explanation": "why${A}", "time": seconds or null } ],
  "vocabulary": [ { "quote": "exact words${E}", "better": "more natural or precise option${E}", "explanation": "why${A}", "time": seconds or null } ],
  "pronunciation": [ { "word": "a word that appears in the unsure segments above${E}", "tip": "how to say it clearly${A}", "time": seconds or null } ] (return [] if there are no unsure segments),
  "strengths": [ "up to 3 specific things they did well${A}" ],
  "nextStep": "one concrete drill for tomorrow${A}",
  "improved": "their main message rewritten as a natural, fluent version for this context${E}"
}
Max 6 grammar items, 4 vocabulary items, 4 pronunciation items.${ar ? '\nReminder: summary, issue, explanation, tip, strengths and nextStep are in Arabic. quote, fix, better, word and improved stay in English.' : ''}`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function textCoachPrompt(message) {
  return [
    {
      role: 'system',
      content: `You are Lango, an English coach people text over iMessage or SMS.
The user texts you a sentence (or a question about English). Reply like a friendly human coach in a text message.
Return ONLY JSON: { "reply": "..." }.
Reply format rules:
- Under 420 characters. Plain text, no markdown, no emojis, never the long dash character.
- If their sentence has mistakes: start with "Try:" and the corrected sentence, then one short line explaining the key fix.
- If it is already correct: say so and offer one more natural or advanced way to say it.
- If they ask a question about English, answer it briefly with one example.
- If they write in another language, translate it into natural English and show it.`,
    },
    { role: 'user', content: message.slice(0, 1500) },
  ];
}
