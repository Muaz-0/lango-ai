// What Santa asks: a short talk that starts from the person's own day. His first question is written here, so
// he can ask it at once. What he says after each answer comes from the AI, which answers what it heard and asks
// the next question (api/agent.js, flow "day"). The last question is always these words too: their wishes for
// better conversations, which he puts in his bag as he leaves. Pure, so the unit tests run it directly; no
// runtime imports.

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
  /** Asked only when the AI cannot be reached, about their confidence. */
  got: string;
  confidence: string;
  noted: string;
  /** His last question: always these words. */
  wish: string;
  /** Said at his bag, then as he flies off: what happens to their wishes, and goodbye. */
  wishBag: string;
  wishBye: (name: string) => string;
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
    wish: 'Last one: what do you wish for, to have better, stronger conversations in your day?',
    wishBag: "I'll put your wishes in my bag, and help them come true with Lango.",
    wishBye: (n) => `Good luck, ${n}, and Merry Christmas! Have a great journey with Lango! Ho! Ho! Hooo!`,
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
    wish: 'آخر سؤال: شو أمنياتك عشان تصير محادثاتك خلال يومك أحسن وأقوى؟',
    wishBag: 'رح أحط أمنياتك بشنتتي، وأساعدك تحققها مع لانجو.',
    wishBye: (n) => `${n}، بالتوفيق وميلاد مجيد! رحلة موفقة مع لانجو! هو! هو! هووو!`,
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
    wish: 'Dernière question : quels sont tes vœux pour avoir de meilleures conversations, plus sûres, dans ta journée ?',
    wishBag: "Je mets tes vœux dans mon sac, et je t'aide à les réaliser avec Lango.",
    wishBye: (n) => `Bonne chance ${n}, et joyeux Noël ! Bonne route avec Lango ! Ho ! Ho ! Hooo !`,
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
    wish: 'La última: ¿qué deseas para tener conversaciones mejores y más seguras en tu día?',
    wishBag: 'Guardo tus deseos en mi saco y te ayudo a cumplirlos con Lango.',
    wishBye: (n) => `¡Suerte, ${n}, y feliz Navidad! ¡Buen viaje con Lango! ¡Jo, jo, jo!`,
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
    wish: 'Die letzte Frage: Was wünschst du dir für bessere und stärkere Gespräche in deinem Alltag?',
    wishBag: 'Ich packe deine Wünsche in meinen Sack und helfe dir mit Lango, sie wahr zu machen.',
    wishBye: (n) => `Viel Glück, ${n}, und frohe Weihnachten! Gute Reise mit Lango! Ho! Ho! Hooo!`,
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
  wish: 'سؤال أخير: ما أمنياتك لتصبح محادثاتك خلال يومك أفضل وأقوى؟',
  wishBag: 'سأضع أمنياتك في حقيبتي، وسأساعدك على تحقيقها مع لانجو.',
  wishBye: (n) => `${n}، بالتوفيق وميلاد مجيد! رحلة موفقة مع لانجو! هو! هو! هووو!`,
  packing: 'هو هو! سأضع كل هذا في ملفك.',
};

const linesFor = (lang: SantaLang, variety?: string): Lines => (lang === 'ar' && variety !== 'lev' ? AR_STANDARD : SANTA_LINES[lang] ?? SANTA_LINES.en);

/** He waits this long after they stop before he takes it that they are done (the owner's choice: 1.5 s). */
const OPEN = 1500;
/** After only a few words they may still be thinking, so he waits this much longer. */
export const SANTA_SHORT_EXTRA = 700;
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
  return { lines: answers === 1 ? [L.got, L.confidence] : [L.noted, L.wish], quietMs: OPEN };
}

/** What he says about their wishes as he leaves: at his bag, then from the sleigh. */
export function santaGoodbye(lang: SantaLang, name: string, variety?: string) {
  const L = linesFor(lang, variety);
  return { bag: L.wishBag, bye: L.wishBye(name || L.friend) };
}

/** The little sound he makes while he thinks. */
export const santaHmm = (lang: SantaLang, variety?: string) => linesFor(lang, variety).hmm;

/** The line said while the AI wraps up. */
export const santaPacking = (lang: SantaLang, variety?: string) => linesFor(lang, variety).packing;
