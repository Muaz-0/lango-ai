import type { ContextKey } from './theme';
import type { Target, Variety } from './target';

export const SAMPLES: { title: string; context: ContextKey; text: string }[] = [
  {
    title: 'Job interview answer',
    context: 'professional',
    text: "So, um, I have been working as a developer since three years. In my last company I was, like, responsible for the backend and, uh, I did a lot of API work. I think I am a very good team player and, you know, I always try to explain my ideas clearly. Um, one thing I want to improve is I don't went to many conferences, so I wanna learn more from other peoples.",
  },
  {
    title: 'Weekend catch up',
    context: 'casual',
    text: "Yeah so last weekend was, like, really fun. Me and my friend we go to the beach on Saturday and, um, the weather was more better than we expected. We ate a ice cream and, uh, played some volleyball. I mean, it was very tired but it was worth it, you know.",
  },
  {
    title: 'Startup pitch',
    context: 'presentation',
    text: "Hi everyone, um, today I want to talk about Lango. So, basically, millions of people learn English from apps but they still freeze in real conversations. Lango listens to your real conversations and, uh, it gives you feedback on grammar, filler words and pronunciation. We have, like, ten beta users and they practice every day. Thank you.",
  },
];

export const PROMPTS: Record<ContextKey, string[]> = {
  casual: ['Tell me about your day.', 'Explain an idea you are working on.', 'Talk about something you are passionate about.', 'Describe a recent experience.', 'Tell me about the best trip you have taken.', 'What did you do last weekend?', 'Describe your favorite food and how it is made.'],
  professional: ['Introduce yourself as if you were in a job interview.', 'Explain a problem you solved at work recently.', 'Give a short update on a project you are working on.'],
  academic: ['Explain a topic you studied recently to a classmate.', 'Argue for or against homework in schools.', 'Summarize a book or article you read.'],
  presentation: ['Pitch your dream product in 60 seconds.', 'Present your hometown to tourists.', 'Give a short toast at a friend\'s wedding.'],
};

/** Arabic learner answers with the kind of mistakes learners really make. */
export const SAMPLES_AR: { title: string; context: ContextKey; variety: Variety; text: string }[] = [
  {
    title: 'Job interview answer',
    context: 'professional',
    variety: 'msa',
    text: 'مرحبا، اسمي جون. أنا أعمل كمهندس منذ ثلاث سنة. يعني، في عملي الأخير أنا كان مسؤول عن فريق صغير. أنا أحب العمل مع الناس لأن هو مفيد جدا. اممم، أنا أريد أن أتعلم أكثر عن شركتكم.',
  },
  {
    title: 'Weekend catch up',
    context: 'casual',
    variety: 'egy',
    text: 'امبارح أنا روحت السوق مع صاحبتي. احنا اشترينا خضار كتير و يعني الجو كان حلو جدا. بعدين احنا أكلنا في مطعم صغير، الأكل كانت جميل.',
  },
  {
    title: 'Startup pitch',
    context: 'presentation',
    variety: 'msa',
    text: 'مرحبا جميعا. اليوم أنا أريد أن أتكلم عن تطبيقنا. التطبيق يساعد الطلاب لتعلم اللغة بسرعة. يعني، هذا مهم جدا لأن كثير طلاب ليس عندهم وقت. نحن نريد ان نجعل التعلم أسهل للجميع.',
  },
];

/** Speaking ideas in simple Fusha, with their meaning for learners who read the app in English. */
export const PROMPTS_AR: Record<ContextKey, { text: string; en: string }[]> = {
  casual: [
    { text: 'حدّثني عن أفضل رحلة قمت بها.', en: 'Tell me about the best trip you have taken.' },
    { text: 'ماذا فعلت في عطلة نهاية الأسبوع؟', en: 'What did you do last weekend?' },
    { text: 'صف أكلتك المفضلة وكيف تُحضَّر.', en: 'Describe your favorite food and how it is made.' },
  ],
  professional: [
    { text: 'عرّف بنفسك كأنك في مقابلة عمل.', en: 'Introduce yourself as if you were in a job interview.' },
    { text: 'تحدّث عن مشكلة حللتها في العمل مؤخراً.', en: 'Explain a problem you solved at work recently.' },
    { text: 'قدّم تحديثاً قصيراً عن مشروع تعمل عليه.', en: 'Give a short update on a project you are working on.' },
  ],
  academic: [
    { text: 'اشرح لزميلك موضوعاً درسته مؤخراً.', en: 'Explain a topic you studied recently to a classmate.' },
    { text: 'هل أنت مع الواجبات المدرسية أم ضدها؟ ولماذا؟', en: 'Are you for or against homework in schools? Why?' },
    { text: 'لخّص كتاباً أو مقالاً قرأته.', en: 'Summarize a book or article you read.' },
  ],
  presentation: [
    { text: 'قدّم فكرة منتج تحلم به في دقيقة واحدة.', en: 'Pitch your dream product in one minute.' },
    { text: 'عرّف السياح بمدينتك.', en: 'Present your hometown to tourists.' },
    { text: 'ألقِ كلمة قصيرة في حفل زفاف صديقك.', en: "Give a short toast at a friend's wedding." },
  ],
};

/** French learner answers with the mistakes English speakers often make. */
export const SAMPLES_FR: { title: string; context: ContextKey; text: string }[] = [
  {
    title: 'Job interview answer',
    context: 'professional',
    text: "Bonjour, je m'appelle John. Euh, je suis 28 ans et je travaille comme développeur depuis trois années. Dans mon dernier travail, j'étais responsable pour le backend. Je suis très excité de travailler avec votre équipe, euh, parce que je aime les nouveaux défis.",
  },
  {
    title: 'Weekend catch up',
    context: 'casual',
    text: "Alors, le weekend dernier, j'ai allé à la plage avec mes amis. Le temps était plus meilleur que on pensait. Genre, on a mangé des glaces et on a joué au volley. C'était très fatigant mais, euh, ça valait la peine, tu vois.",
  },
  {
    title: 'Startup pitch',
    context: 'presentation',
    text: "Bonjour à tous. Aujourd'hui je veux parler de notre application. Beaucoup des gens apprennent le français mais ils ont peur de parler. Notre application écoute vous et donne des corrections. Euh, nous avons dix utilisateurs et ils pratiquent chaque jour.",
  },
];

/** Speaking ideas in simple French, with their meaning for learners who read the app in English. */
export const PROMPTS_FR: Record<ContextKey, { text: string; en: string }[]> = {
  casual: [
    { text: 'Parle-moi du plus beau voyage que tu as fait.', en: 'Tell me about the best trip you have taken.' },
    { text: "Qu'est-ce que tu as fait le week-end dernier ?", en: 'What did you do last weekend?' },
    { text: 'Décris ton plat préféré et comment on le prépare.', en: 'Describe your favorite food and how it is made.' },
  ],
  professional: [
    { text: "Présente-toi comme dans un entretien d'embauche.", en: 'Introduce yourself as if you were in a job interview.' },
    { text: "Explique un problème que tu as résolu au travail récemment.", en: 'Explain a problem you solved at work recently.' },
    { text: 'Fais un court point sur un projet en cours.', en: 'Give a short update on a project you are working on.' },
  ],
  academic: [
    { text: "Explique à un camarade un sujet que tu as étudié récemment.", en: 'Explain a topic you studied recently to a classmate.' },
    { text: "Es-tu pour ou contre les devoirs à l'école ? Pourquoi ?", en: 'Are you for or against homework in schools? Why?' },
    { text: 'Résume un livre ou un article que tu as lu.', en: 'Summarize a book or article you read.' },
  ],
  presentation: [
    { text: 'Présente le produit de tes rêves en une minute.', en: 'Pitch your dream product in one minute.' },
    { text: 'Présente ta ville natale à des touristes.', en: 'Present your hometown to tourists.' },
    { text: "Porte un petit toast au mariage d'un ami.", en: "Give a short toast at a friend's wedding." },
  ],
};

/** Spanish learner answers with the mistakes English speakers often make. */
export const SAMPLES_ES: { title: string; context: ContextKey; text: string }[] = [
  {
    title: 'Job interview answer',
    context: 'professional',
    text: 'Hola, me llamo John. Eh, soy 28 años y trabajo como desarrollador desde tres años. En mi último trabajo, fui responsable por el backend. Estoy muy excitado de trabajar con su equipo, este, porque yo gusto los nuevos desafíos.',
  },
  {
    title: 'Weekend catch up',
    context: 'casual',
    text: 'Bueno, el fin de semana pasado, fui a la playa con mis amigos. El tiempo era más mejor que pensábamos. O sea, comimos helados y jugamos voleibol. Estaba muy cansado pero valió la pena, ¿sabes?',
  },
  {
    title: 'Startup pitch',
    context: 'presentation',
    text: 'Hola a todos. Hoy quiero hablar de nuestra aplicación. Mucha gente aprende español pero tienen miedo de hablar. Nuestra aplicación escucha a ti y da correcciones. Eh, tenemos diez usuarios y practican cada día.',
  },
];

/** Speaking ideas in simple Spanish, with their meaning for learners who read the app in English. */
export const PROMPTS_ES: Record<ContextKey, { text: string; en: string }[]> = {
  casual: [
    { text: 'Háblame del mejor viaje que has hecho.', en: 'Tell me about the best trip you have taken.' },
    { text: '¿Qué hiciste el fin de semana pasado?', en: 'What did you do last weekend?' },
    { text: 'Describe tu comida favorita y cómo se prepara.', en: 'Describe your favorite food and how it is made.' },
  ],
  professional: [
    { text: 'Preséntate como si estuvieras en una entrevista de trabajo.', en: 'Introduce yourself as if you were in a job interview.' },
    { text: 'Explica un problema que resolviste en el trabajo hace poco.', en: 'Explain a problem you solved at work recently.' },
    { text: 'Da una breve actualización de un proyecto en el que trabajas.', en: 'Give a short update on a project you are working on.' },
  ],
  academic: [
    { text: 'Explícale a un compañero un tema que estudiaste hace poco.', en: 'Explain a topic you studied recently to a classmate.' },
    { text: '¿Estás a favor o en contra de los deberes en la escuela? ¿Por qué?', en: 'Are you for or against homework in schools? Why?' },
    { text: 'Resume un libro o un artículo que leíste.', en: 'Summarize a book or article you read.' },
  ],
  presentation: [
    { text: 'Presenta el producto de tus sueños en un minuto.', en: 'Pitch your dream product in one minute.' },
    { text: 'Presenta tu ciudad natal a unos turistas.', en: 'Present your hometown to tourists.' },
    { text: 'Haz un brindis corto en la boda de un amigo.', en: "Give a short toast at a friend's wedding." },
  ],
};

/** German learner answers with the mistakes English speakers often make. */
export const SAMPLES_DE: { title: string; context: ContextKey; text: string }[] = [
  {
    title: 'Job interview answer',
    context: 'professional',
    text: 'Hallo, ich heiße John. Äh, ich bin 28 Jahre alt und ich arbeite als Entwickler für drei Jahre. In meinem letzten Job ich war verantwortlich für das Backend. Ich freue mich sehr, mit Ihr Team zu arbeiten, ähm, weil ich mag neue Herausforderungen.',
  },
  {
    title: 'Weekend catch up',
    context: 'casual',
    text: 'Also, letztes Wochenende ich bin mit meine Freunde zum Strand gefahren. Das Wetter war mehr besser als wir gedacht haben. Wir haben halt Eis gegessen und Volleyball gespielt. Am Abend ich war sehr kalt, aber es hat Spaß gemacht, weißt du?',
  },
  {
    title: 'Startup pitch',
    context: 'presentation',
    text: 'Hallo zusammen. Heute ich möchte über unsere App sprechen. Viele Leute lernen Deutsch, aber sie haben Angst zu sprechen. Unsere App hört zu dir und gibt Korrekturen. Äh, wir haben zehn Benutzer und sie üben jeder Tag.',
  },
];

/** Speaking ideas in simple German, with their meaning for learners who read the app in English. */
export const PROMPTS_DE: Record<ContextKey, { text: string; en: string }[]> = {
  casual: [
    { text: 'Erzähl mir von der besten Reise, die du je gemacht hast.', en: 'Tell me about the best trip you have taken.' },
    { text: 'Was hast du letztes Wochenende gemacht?', en: 'What did you do last weekend?' },
    { text: 'Beschreib dein Lieblingsessen und wie man es macht.', en: 'Describe your favorite food and how it is made.' },
  ],
  professional: [
    { text: 'Stell dich vor, als wärst du in einem Vorstellungsgespräch.', en: 'Introduce yourself as if you were in a job interview.' },
    { text: 'Erklär ein Problem, das du vor Kurzem bei der Arbeit gelöst hast.', en: 'Explain a problem you solved at work recently.' },
    { text: 'Gib ein kurzes Update zu einem Projekt, an dem du arbeitest.', en: 'Give a short update on a project you are working on.' },
  ],
  academic: [
    { text: 'Erklär einem Mitstudenten ein Thema, das du vor Kurzem gelernt hast.', en: 'Explain a topic you studied recently to a classmate.' },
    { text: 'Bist du für oder gegen Hausaufgaben in der Schule? Warum?', en: 'Are you for or against homework in schools? Why?' },
    { text: 'Fass ein Buch oder einen Artikel zusammen, den du gelesen hast.', en: 'Summarize a book or article you read.' },
  ],
  presentation: [
    { text: 'Stell dein Traumprodukt in einer Minute vor.', en: 'Pitch your dream product in one minute.' },
    { text: 'Stell Touristen deine Heimatstadt vor.', en: 'Present your hometown to tourists.' },
    { text: 'Halte einen kurzen Toast auf der Hochzeit eines Freundes.', en: "Give a short toast at a friend's wedding." },
  ],
};

type Sample = { title: string; context: ContextKey; text: string; variety?: Variety };

/** Samples for the language being practiced. */
export function samplesFor(target: Target): Sample[] {
  return target === 'ar' ? SAMPLES_AR : target === 'fr' ? SAMPLES_FR : target === 'es' ? SAMPLES_ES : target === 'de' ? SAMPLES_DE : SAMPLES;
}

/** Speaking ideas for the language being practiced, with an English meaning for other languages. */
export function ideasFor(target: Target, context: ContextKey): { text: string; en: string }[] {
  if (target === 'ar') return PROMPTS_AR[context];
  if (target === 'fr') return PROMPTS_FR[context];
  if (target === 'es') return PROMPTS_ES[context];
  if (target === 'de') return PROMPTS_DE[context];
  return PROMPTS[context].map((text) => ({ text, en: '' }));
}

/** Example shown in the empty Write box, with the kind of mistakes Lango catches. */
export const WRITE_EXAMPLE: Record<Target, string> = {
  en: 'For example: Yesterday I go to the office and we discuss about the new project...',
  ar: 'مثلاً: أمس أنا ذهبت إلى المكتب ونحن تكلمنا عن المشروع الجديد...',
  fr: 'Par exemple : Hier je vais au bureau et nous discutons sur le nouveau projet...',
  es: 'Por ejemplo: Ayer yo voy a la oficina y nosotros discutimos sobre el nuevo proyecto...',
  de: 'Zum Beispiel: Gestern ich gehe ins Büro und wir diskutieren über das neue Projekt...',
};
