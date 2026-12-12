import type { ContextKey } from './theme';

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
