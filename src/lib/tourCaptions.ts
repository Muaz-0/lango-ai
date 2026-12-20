/**
 * What the narrator says in the intro video, with the seconds each line starts and ends.
 * Shown as captions under the video in the app language, so the video can be followed without sound.
 * The times come from the video's own narration track; change them together with the video.
 */
export const TOUR_CAPTIONS: { from: number; to: number; body: string }[] = [
  { from: 0.5, to: 4.3, body: 'What if your everyday conversations were your English lessons?' },
  { from: 5.1, to: 10.5, body: 'With Lango AI, they are. When a conversation starts, tap record.' },
  { from: 10.9, to: 15.3, body: 'Lango asks for your microphone first, and it only listens after you tap.' },
  { from: 16.1, to: 18.7, body: 'Then just talk, the way you normally do.' },
  { from: 19.1, to: 23.5, body: 'You always see when it is recording, and you can stop or cancel at any time.' },
  { from: 24.2, to: 27.3, body: 'Seconds later, your personal report is ready.' },
  { from: 27.5, to: 33.1, body: 'Grammar mistakes, word choices, filler words, and more natural ways to say it.' },
  { from: 33.4, to: 37.2, body: "Lango doesn't just show what went wrong. It explains why." },
  { from: 38.1, to: 41.1, body: 'Then it gives you new sentences to practice out loud.' },
  { from: 42.0, to: 45.6, body: 'No hours of studying. No artificial exercises.' },
  { from: 45.6, to: 51.3, body: 'Just your real conversations, making you a more confident communicator every day.' },
  { from: 52.3, to: 56.2, body: 'Lango AI. Speak smarter. Learn faster.' },
  { from: 56.9, to: 60, body: 'Learn from your mistakes.' },
];

/** Which caption is on screen at this second of the video, or -1 between lines. */
export function captionAt(seconds: number): number {
  for (let i = 0; i < TOUR_CAPTIONS.length; i++) {
    if (seconds >= TOUR_CAPTIONS[i].from && seconds < TOUR_CAPTIONS[i].to) return i;
  }
  return -1;
}
