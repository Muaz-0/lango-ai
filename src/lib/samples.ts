import type { ContextKey } from './theme';
import type { Variety } from './target';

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
  casual: ['Tell me about the best trip you have taken.', 'What did you do last weekend?', 'Describe your favorite food and how it is made.'],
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
export const PROMPTS_AR: Record<ContextKey, { ar: string; en: string }[]> = {
  casual: [
    { ar: 'حدّثني عن أفضل رحلة قمت بها.', en: 'Tell me about the best trip you have taken.' },
    { ar: 'ماذا فعلت في عطلة نهاية الأسبوع؟', en: 'What did you do last weekend?' },
    { ar: 'صف أكلتك المفضلة وكيف تُحضَّر.', en: 'Describe your favorite food and how it is made.' },
  ],
  professional: [
    { ar: 'عرّف بنفسك كأنك في مقابلة عمل.', en: 'Introduce yourself as if you were in a job interview.' },
    { ar: 'تحدّث عن مشكلة حللتها في العمل مؤخراً.', en: 'Explain a problem you solved at work recently.' },
    { ar: 'قدّم تحديثاً قصيراً عن مشروع تعمل عليه.', en: 'Give a short update on a project you are working on.' },
  ],
  academic: [
    { ar: 'اشرح لزميلك موضوعاً درسته مؤخراً.', en: 'Explain a topic you studied recently to a classmate.' },
    { ar: 'هل أنت مع الواجبات المدرسية أم ضدها؟ ولماذا؟', en: 'Are you for or against homework in schools? Why?' },
    { ar: 'لخّص كتاباً أو مقالاً قرأته.', en: 'Summarize a book or article you read.' },
  ],
  presentation: [
    { ar: 'قدّم فكرة منتج تحلم به في دقيقة واحدة.', en: 'Pitch your dream product in one minute.' },
    { ar: 'عرّف السياح بمدينتك.', en: 'Present your hometown to tourists.' },
    { ar: 'ألقِ كلمة قصيرة في حفل زفاف صديقك.', en: "Give a short toast at a friend's wedding." },
  ],
};
