// What Santa asks, in order: four short, easy questions that build the person's profile and goal. They are
// written here (not generated) so that he can answer at once: their voice is fetched one turn ahead. What he
// says back depends on what was heard. The last step, his joke and the profile itself, is made by the AI from
// their real answers (api/agent.js). Pure, so the unit tests run it directly; no runtime imports.

export type SantaLang = 'en' | 'ar' | 'fr' | 'es' | 'de';

export type SantaStep = {
  /** What he says now, one short line each. */
  lines: string[];
  /** How long a silence ends the person's answer to this question (ms): short for easy ones. */
  quietMs: number;
};

type Lines = {
  friend: string;
  hello: (name: string) => string;
  work: string;
  /** Said back to the first answer. */
  heard: { student: string; customers: string; builder: string; other: string };
  confidence: string;
  again: string;
  yes: string;
  no: string;
  unsure: string;
  goal: string;
  wish: string;
  hard: string;
  noted: string;
  /** Said while the AI reads the answers, after the last one. */
  packing: string;
};

export const SANTA_LINES: Record<SantaLang, Lines> = {
  en: {
    friend: 'my friend',
    hello: (n) => `Ho! Ho! Hooo! Hello ${n}, I'm Lango Santa! Let's build your profile.`,
    work: 'First one: do you work, or study?',
    heard: { student: 'A student, lovely! That goes in your profile.', customers: 'Customers all day, respect! That goes in your profile.', builder: 'Building something big, wow! That goes in your profile.', other: 'Nice! That goes in your profile.' },
    confidence: 'Do you want to feel more confident when you talk in meetings, or with people around you?',
    again: 'So I get it right: more confidence, yes or no?',
    yes: 'Love it!',
    no: 'Fair enough!',
    unsure: 'Got it!',
    goal: "What's your goal? What do you want to gain in your daily conversations?",
    wish: 'So what would you like to get better at with Lango?',
    hard: 'Last one: what is hardest for you, finding words, grammar, or nerves?',
    noted: 'Great goal!',
    packing: 'Ho ho! Let me pack all that into your profile.',
  },
  ar: {
    friend: 'يا صاحبي',
    hello: (n) => `هو! هو! هووو! أهلا ${n}، أنا لانجو سانتا! خلينا نبني ملفك.`,
    work: 'أول سؤال: بتشتغل ولا بتدرس؟',
    heard: { student: 'طالب، حلو! هاي بتنحط بملفك.', customers: 'مع الزباين كل اليوم، يعطيك العافية! هاي بتنحط بملفك.', builder: 'عم تبني إشي كبير! هاي بتنحط بملفك.', other: 'حلو! هاي بتنحط بملفك.' },
    confidence: 'بدك تحس بثقة أكبر لما تحكي بالاجتماعات أو مع الناس حواليك؟',
    again: 'عشان أفهم صح: بدك ثقة أكبر، آه ولا لأ؟',
    yes: 'ممتاز!',
    no: 'ولا يهمك!',
    unsure: 'تمام!',
    goal: 'شو هدفك؟ شو حابب تكسب بمحادثاتك اليومية؟',
    wish: 'طيب بشو حابب تتحسن مع لانجو؟',
    hard: 'آخر سؤال: شو أصعب إشي عليك، الكلمات، القواعد، ولا التوتر؟',
    noted: 'هدف حلو!',
    packing: 'هو هو! خليني أحط كل هاد بملفك.',
  },
  fr: {
    friend: 'mon ami',
    hello: (n) => `Ho ! Ho ! Hooo ! Salut ${n}, je suis Lango Santa ! Créons ton profil.`,
    work: 'Première question : tu travailles ou tu étudies ?',
    heard: { student: 'Étudiant, super ! Je le note dans ton profil.', customers: 'Des clients toute la journée, bravo ! Je le note dans ton profil.', builder: 'Tu construis quelque chose de grand ! Je le note dans ton profil.', other: 'Super ! Je le note dans ton profil.' },
    confidence: 'Tu veux te sentir plus sûr de toi quand tu parles en réunion ou avec les gens autour de toi ?',
    again: 'Pour bien comprendre : plus de confiance, oui ou non ?',
    yes: 'Génial !',
    no: 'Pas de souci !',
    unsure: "C'est noté !",
    goal: "C'est quoi ton objectif ? Qu'aimerais-tu gagner dans tes conversations de tous les jours ?",
    wish: 'Alors, dans quoi aimerais-tu progresser avec Lango ?',
    hard: 'Dernière question : le plus dur pour toi, les mots, la grammaire ou le trac ?',
    noted: 'Bel objectif !',
    packing: 'Ho ho ! Je mets tout ça dans ton profil.',
  },
  es: {
    friend: 'amigo',
    hello: (n) => `¡Jo, jo, jo! Hola ${n}, ¡soy Lango Santa! Vamos a crear tu perfil.`,
    work: 'Primera pregunta: ¿trabajas o estudias?',
    heard: { student: '¡Estudiando, qué bien! Va a tu perfil.', customers: '¡Clientes todo el día, respeto! Va a tu perfil.', builder: '¡Construyendo algo grande! Va a tu perfil.', other: '¡Qué bien! Va a tu perfil.' },
    confidence: '¿Quieres sentirte más seguro al hablar en reuniones o con la gente que te rodea?',
    again: 'Para entenderlo bien: ¿más confianza, sí o no?',
    yes: '¡Me encanta!',
    no: '¡Muy bien!',
    unsure: '¡Entendido!',
    goal: '¿Cuál es tu meta? ¿Qué quieres ganar en tus conversaciones de cada día?',
    wish: 'Entonces, ¿en qué te gustaría mejorar con Lango?',
    hard: 'La última: ¿qué te cuesta más, las palabras, la gramática o los nervios?',
    noted: '¡Buena meta!',
    packing: '¡Jo, jo! Guardo todo esto en tu perfil.',
  },
  de: {
    friend: 'mein Freund',
    hello: (n) => `Ho! Ho! Hooo! Hallo ${n}, ich bin Lango Santa! Bauen wir dein Profil.`,
    work: 'Erste Frage: Arbeitest du oder studierst du?',
    heard: { student: 'Du studierst, schön! Das kommt in dein Profil.', customers: 'Den ganzen Tag Kunden, Respekt! Das kommt in dein Profil.', builder: 'Du baust etwas Großes auf! Das kommt in dein Profil.', other: 'Schön! Das kommt in dein Profil.' },
    confidence: 'Möchtest du dich sicherer fühlen, wenn du in Meetings oder mit Menschen um dich sprichst?',
    again: 'Damit ich es richtig verstehe: mehr Sicherheit, ja oder nein?',
    yes: 'Wunderbar!',
    no: 'Alles klar!',
    unsure: 'Verstanden!',
    goal: 'Was ist dein Ziel? Was möchtest du in deinen Gesprächen im Alltag gewinnen?',
    wish: 'Worin möchtest du dann mit Lango besser werden?',
    hard: 'Letzte Frage: Was fällt dir am schwersten, Wörter, Grammatik oder Nervosität?',
    noted: 'Ein gutes Ziel!',
    packing: 'Ho ho! Ich packe alles in dein Profil.',
  },
};

// Standard Arabic, for a learner who did not choose Levantine.
const AR_STANDARD: Lines = {
  friend: 'يا صديقي',
  hello: (n) => `هو! هو! هووو! مرحبا ${n}، أنا لانجو سانتا! لنبنِ ملفك.`,
  work: 'السؤال الأول: هل تعمل أم تدرس؟',
  heard: { student: 'طالب، رائع! سأضيف هذا إلى ملفك.', customers: 'مع العملاء كل يوم، أحسنت! سأضيف هذا إلى ملفك.', builder: 'تبني شيئا كبيرا! سأضيف هذا إلى ملفك.', other: 'رائع! سأضيف هذا إلى ملفك.' },
  confidence: 'هل تريد أن تشعر بثقة أكبر عندما تتحدث في الاجتماعات أو مع من حولك؟',
  again: 'لأفهمك جيدا: ثقة أكبر، نعم أم لا؟',
  yes: 'ممتاز!',
  no: 'لا بأس!',
  unsure: 'حسنا!',
  goal: 'ما هدفك؟ ماذا تريد أن تكسب في محادثاتك اليومية؟',
  wish: 'إذن، في ماذا تريد أن تتحسن مع لانجو؟',
  hard: 'السؤال الأخير: ما الأصعب عليك، الكلمات أم القواعد أم التوتر؟',
  noted: 'هدف رائع!',
  packing: 'هو هو! سأضع كل هذا في ملفك.',
};

const linesFor = (lang: SantaLang, variety?: string): Lines => (lang === 'ar' && variety !== 'lev' ? AR_STANDARD : SANTA_LINES[lang] ?? SANTA_LINES.en);

// How long a silence ends an answer: a yes or a job needs less room to think than a goal.
const QUICK = 1900;
const SHORT = 2000;
const OPEN = 2600;

/** Words of a sentence, lower case, accents and Arabic hamza forms made plain. */
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f]/g, '').replace(/[أإآ]/g, 'ا').match(/[\p{L}\p{N}']+/gu) || [];

const NO = ['no', 'nope', 'not', 'nah', 'dont', "don't", "wouldn't", 'never', 'لا', 'لأ', 'مش', 'ما', 'مو', 'non', 'pas', 'nein', 'nicht'];
// A plain yes; and words that are a yes only when nothing in the answer says no ("I would rather not").
const YES = ['yes', 'yeah', 'yep', 'yup', 'sure', 'definitely', 'absolutely', 'ok', 'okay', 'اه', 'نعم', 'ايوه', 'اكيد', 'طبعا', 'ياريت', 'ماشي', 'تمام', 'oui', 'ouais', 'claro', 'vale', 'ja', 'klar', 'naturlich', 'gerne', 'gern'];
const SOFT_YES = ['course', 'want', 'would', 'love', 'please', 'do', 'بدي', 'بحب', 'sur', 'veux', 'volontiers', 'si', 'quiero', 'mochte'];
// "Why not" is a yes although it is made of a no, and "I don't know" is neither.
const WHY_NOT = /\b(why not|pourquoi pas|por que no|warum nicht)\b|ليش لا|ليه لا|لم لا|ولم لا/;
const DONT_KNOW = /\b(don't know|dont know|not sure|je sais pas|sais pas|no se|weiss nicht|weiß nicht)\b|ما بعرف|مش عارف|مش متاكد|لا اعرف|لست متاكد/;

/** What a reply to a yes or no question meant, or null when it cannot be told. */
export function yesOrNo(answer: string): 'yes' | 'no' | null {
  const w = words(answer);
  const all = w.join(' ');
  if (WHY_NOT.test(all)) return 'yes';
  if (DONT_KNOW.test(all)) return null;
  const no = w.findIndex((x) => NO.includes(x));
  const yes = w.findIndex((x) => YES.includes(x));
  // The first of the two decides: "yes, not too much" is a yes, "no, I don't want to" a no.
  if (no >= 0) return yes >= 0 && yes < no ? 'yes' : 'no';
  return yes >= 0 || w.some((x) => SOFT_YES.includes(x)) ? 'yes' : null;
}

// What he says back only when it is plain. Anything mixed or negated ("I work, I don't study", "I teach at a
// school") gets the neutral "Nice!": a wrong guess said aloud is worse than none.
const KINDS: [keyof Lines['heard'], RegExp][] = [
  ['student', /\b(i study|i'm studying|i am studying|a student|i'm a student|student at|je suis etudiant|j'etudie|soy estudiante|estudio en|ich studiere|ich bin student)\b|بدرس|ادرس|انا طالب|^طالب/],
  ['customers', /\b(customers?|clients?|sales|kunden|ventes|ventas|clientes)\b|زباين|زبون|عملاء|مبيعات/],
  ['builder', /\b(founder|cofounder|co-founder|my startup|my own company|my own business|ceo|entrepreneur|fondateur|fundador|grunder)\b|مؤسس|شركتي|مشروعي/],
];
export function kindOf(answer: string): keyof Lines['heard'] {
  const s = words(answer).join(' ');
  const negated = words(answer).some((x) => NO.includes(x));
  const worksToo = /\b(work|teach|teacher|job)\b|بشتغل|اعمل|مدرس |استاذ|معلم/.test(`${s} `);
  if (negated) return 'other';
  const found = KINDS.filter(([, re]) => re.test(s)).map(([k]) => k);
  if (found[0] === 'student' && worksToo) return 'other';
  return found.length === 1 ? found[0] : 'other';
}

/** A yes or no that was too unclear and short to build on: he asks once more. */
const unclear = (answer: string) => yesOrNo(answer) === null && words(answer).length < 4;

/**
 * What Santa says after these answers, or null when he has asked everything and the AI wraps up. The same
 * answers always give the same step, so a turn can be tried again safely.
 */
export function santaStep(lang: SantaLang, name: string, answers: string[], variety?: string): SantaStep | null {
  const L = linesFor(lang, variety);
  const n = answers.length;
  if (n === 0) return { lines: [L.hello(name || L.friend), L.work], quietMs: QUICK };
  if (n === 1) return { lines: [L.heard[kindOf(answers[0])], L.confidence], quietMs: SHORT };
  const asked = unclear(answers[1]);
  if (n === 2 && asked) return { lines: [L.again], quietMs: QUICK };
  // The confidence answer: the second reply to it when he had to ask again.
  const said = asked ? answers[2] : answers[1];
  const goalAt = asked ? 3 : 2;
  if (n === goalAt) {
    const v = yesOrNo(said);
    return v === 'no' ? { lines: [L.no, L.wish], quietMs: OPEN } : { lines: [v === 'yes' ? L.yes : L.unsure, L.goal], quietMs: OPEN };
  }
  if (n === goalAt + 1) return { lines: [L.noted, L.hard], quietMs: SHORT };
  return null;
}

/** Every line that could follow the answer to this step, so its voice can be fetched while the person talks. */
export function santaNextLines(lang: SantaLang, step: SantaStep, variety?: string): string[] {
  const L = linesFor(lang, variety);
  if (step.lines.includes(L.work)) return [...Object.values(L.heard), L.confidence];
  if (step.lines.includes(L.confidence) || step.lines.includes(L.again)) return [L.yes, L.goal, L.no, L.wish, L.unsure];
  if (step.lines.includes(L.goal) || step.lines.includes(L.wish)) return [L.noted, L.hard];
  return [L.packing];
}

/** The line said while the AI wraps up. */
export const santaPacking = (lang: SantaLang, variety?: string) => linesFor(lang, variety).packing;
