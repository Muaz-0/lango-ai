/**
 * What the narrator says in the intro video, with the seconds each line starts and ends.
 * Shown as captions under the video in the app language, so the video can be followed without sound.
 * The times come from the video's own narration track; change them together with the video.
 */
export const TOUR_CAPTIONS: { from: number; to: number; body: string }[] = [
  { from: 0.7, to: 4.6, body: 'What if your everyday conversations were your English lessons?' },
  { from: 5.6, to: 10.7, body: 'With Lango, they are. When a conversation starts, tap record.' },
  { from: 11.0, to: 15.6, body: 'Lango asks for your microphone first, and it only listens after you tap.' },
  { from: 16.5, to: 19.3, body: 'Then just talk, the way you normally do.' },
  { from: 19.7, to: 24.7, body: 'You always see when it is recording, and you can stop or cancel at any time.' },
  { from: 25.2, to: 28.4, body: 'Seconds later, your personal report is ready.' },
  { from: 28.7, to: 34.8, body: 'Grammar mistakes, word choices, filler words, and more natural ways to say what you meant.' },
  { from: 36.0, to: 41.7, body: "Lango doesn't just show what went wrong. It explains why, in your own language." },
  { from: 42.1, to: 45.9, body: 'Then it gives you new sentences to practice out loud.' },
  { from: 47.4, to: 51.2, body: 'No hours of studying. No artificial exercises.' },
  { from: 51.2, to: 56.4, body: 'Just your real conversations, making you more confident every day.' },
  { from: 57.0, to: 60.6, body: 'Lango AI. Your personal English coach.' },
];

/** Which caption is on screen at this second of the video, or -1 between lines. */
export function captionAt(seconds: number): number {
  for (let i = 0; i < TOUR_CAPTIONS.length; i++) {
    if (seconds >= TOUR_CAPTIONS[i].from && seconds < TOUR_CAPTIONS[i].to) return i;
  }
  return -1;
}
