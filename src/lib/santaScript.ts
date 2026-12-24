// What Santa asks: a short talk that starts from the person's own day. His first question is written here, so
// he can ask it at once. What he says after each answer comes from the AI, which answers what it heard and asks
// the next question (api/agent.js, flow "day"), ending on their confidence and their goal. Pure, so the unit
// tests run it directly; no runtime imports.

export type SantaLang = 'en' | 'ar' | 'fr' | 'es' | 'de';

export type SantaStep = {
  /** What he says now, one short line each. */
  lines: string[];
  /** How long a silence ends the person's answer to this question (ms). */
  quietMs: number;
};

type Lines = {
  friend: string;
  hello: (name: string) => string;
  /** His first question, the only one that is always these words. */
  day: string;
  /** A plain listening sound while the AI reads an answer (it may have been a sad one, so no laugh). */
  hmm: string;
  /** Asked only when the AI cannot be reached: about their confidence, then their goal. */
  got: string;
  confidence: string;
  noted: string;
  goal: string;
  /** Said while the AI wraps up, after the last answer. */
  packing: string;
};

export const SANTA_LINES: Record<SantaLang, Lines> = {
  en: {
    friend: 'my friend',
    hello: (n) => `Ho! Ho! Hooo! Hello ${n}, I'm Lango Santa!`,
    day: 'Tell me, what was the best thing that happened to you today?',
    hmm: 'Mm-hmm.',
    got: 'Got it!',
    confidence: 'When you talk with people in your day, where would you like to feel more confident?',
    noted: 'I hear you.',
    goal: "What's one thing you want to say with confidence in your next conversation?",
    packing: 'Ho ho! Let me pack all that into your profile.',
  },
  ar: {
    friend: 'يا صاحبي',
    hello: (n) => `هو! هو! هووو! أهلا ${n}، أنا لانجو سانتا!`,
    day: 'احكيلي، شو أحلى إشي صار معك اليوم؟',
    hmm: 'آها.',
    got: 'تمام!',
    confidence: 'لما تحكي مع الناس خلال يومك، وين بتحب تحس بثقة أكبر؟',
    noted: 'سامعك.',
    goal: 'شو الإشي اللي بدك تحكيه بثقة بمحادثتك الجاي؟',
    packing: 'هو هو! خليني أحط كل هاد بملفك.',
  },
  fr: {
    friend: 'mon ami',
    hello: (n) => `Ho ! Ho ! Hooo ! Salut ${n}, je suis Lango Santa !`,
    day: "Raconte-moi, c'est quoi la meilleure chose qui t'est arrivée aujourd'hui ?",
    hmm: 'Mmh, oui.',
    got: "C'est noté !",
    confidence: "Quand tu parles avec les gens dans ta journée, où aimerais-tu te sentir plus sûr de toi ?",
    noted: "Je t'écoute.",
    goal: "Qu'aimerais-tu dire avec assurance dans ta prochaine conversation ?",
    packing: 'Ho ho ! Je mets tout ça dans ton profil.',
  },
  es: {
    friend: 'amigo',
    hello: (n) => `¡Jo, jo, jo! Hola ${n}, ¡soy Lango Santa!`,
    day: 'Cuéntame, ¿qué es lo mejor que te ha pasado hoy?',
    hmm: 'Ajá.',
    got: '¡Entendido!',
    confidence: 'Cuando hablas con la gente durante el día, ¿dónde te gustaría sentirte más seguro?',
    noted: 'Te escucho.',
    goal: '¿Qué te gustaría decir con seguridad en tu próxima conversación?',
    packing: '¡Jo, jo! Guardo todo esto en tu perfil.',
  },
  de: {
    friend: 'mein Freund',
    hello: (n) => `Ho! Ho! Hooo! Hallo ${n}, ich bin Lango Santa!`,
    day: 'Erzähl mal, was war heute das Schönste, das dir passiert ist?',
    hmm: 'Mhm.',
    got: 'Verstanden!',
    confidence: 'Wenn du im Alltag mit Menschen sprichst, wo möchtest du dich sicherer fühlen?',
    noted: 'Ich höre dich.',
    goal: 'Was möchtest du in deinem nächsten Gespräch mit Sicherheit sagen?',
    packing: 'Ho ho! Ich packe alles in dein Profil.',
  },
};

// Standard Arabic, for a learner who did not choose Levantine.
const AR_STANDARD: Lines = {
  friend: 'يا صديقي',
  hello: (n) => `هو! هو! هووو! مرحبا ${n}، أنا لانجو سانتا!`,
  day: 'أخبرني، ما أجمل شيء حدث لك اليوم؟',
  hmm: 'آها.',
  got: 'حسنا!',
  confidence: 'عندما تتحدث مع الناس خلال يومك، أين تحب أن تشعر بثقة أكبر؟',
  noted: 'أنا أسمعك.',
  goal: 'ما الذي تريد أن تقوله بثقة في محادثتك القادمة؟',
  packing: 'هو هو! سأضع كل هذا في ملفك.',
};

const linesFor = (lang: SantaLang, variety?: string): Lines => (lang === 'ar' && variety !== 'lev' ? AR_STANDARD : SANTA_LINES[lang] ?? SANTA_LINES.en);

/** His questions ask for a little story, so a pause to think does not end the answer. */
const OPEN = 2400;
/** How many answers he hears before he wraps up. */
export const SANTA_ANSWERS = 3;

/**
 * Santa's own words for this turn, or null when he has asked everything and the AI wraps up. The first turn is
 * always these words. After it, the app asks the AI to answer what it heard and to ask the next question; these
 * lines are used only when that cannot be reached.
 */
export function santaStep(lang: SantaLang, name: string, answers: number, variety?: string): SantaStep | null {
  const L = linesFor(lang, variety);
  if (answers === 0) return { lines: [L.hello(name || L.friend), L.day], quietMs: OPEN };
  if (answers >= SANTA_ANSWERS) return null;
  return { lines: answers === 1 ? [L.got, L.confidence] : [L.noted, L.goal], quietMs: OPEN };
}

/** The little sound he makes while he thinks. */
export const santaHmm = (lang: SantaLang, variety?: string) => linesFor(lang, variety).hmm;

/** The line said while the AI wraps up. */
export const santaPacking = (lang: SantaLang, variety?: string) => linesFor(lang, variety).packing;
