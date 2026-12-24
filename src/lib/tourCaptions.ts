/**
 * What the narrator says in the intro video, with the seconds each line starts and ends.
 * Shown as captions under the video in the app language, so the video can be followed without sound.
 * The times come from the video's own narration track; change them together with the video.
 */
export const TOUR_CAPTIONS: { from: number; to: number; body: string }[] = [
  { from: 0.5, to: 5.2, body: 'So, what if your everyday conversations were your English lessons?' },
  { from: 5.3, to: 9.9, body: 'With Lango, they are. You just turn on the Live Coach.' },
  { from: 10.5, to: 15, body: "It listens while you talk, and there's always a sign on screen when it's on." },
  { from: 16.7, to: 22, body: 'Teach it your voice, and when you record with other people, it focuses on you.' },
  { from: 24, to: 27.6, body: 'Then it writes down what you said and finds your mistakes.' },
  { from: 27.6, to: 31.05, body: 'Grammar, word choice, even your filler words.' },
  { from: 31.1, to: 35.5, body: 'So you feel confident in meetings, in everyday conversations,' },
  { from: 35.5, to: 37.7, body: 'and you just communicate better.' },
  { from: 37.75, to: 43.1, body: 'Lango builds your own speaking profile, so you really learn from your daily mistakes.' },
  { from: 43.1, to: 44.8, body: 'And you earn points.' },
  { from: 44.9, to: 48.8, body: 'And week by week, you actually see yourself getting better.' },
  { from: 50.6, to: 55.2, body: "It's the first AI coach that turns your daily mistakes into confidence." },
  { from: 55.4, to: 60, body: 'Lango AI. Speak smarter. Learn faster.' },
];

/** Which caption is on screen at this second of the video, or -1 between lines. */
export function captionAt(seconds: number): number {
  for (let i = 0; i < TOUR_CAPTIONS.length; i++) {
    if (seconds >= TOUR_CAPTIONS[i].from && seconds < TOUR_CAPTIONS[i].to) return i;
  }
  return -1;
}
