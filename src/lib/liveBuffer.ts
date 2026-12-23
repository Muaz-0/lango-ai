// The Live Coach hears the day in short parts. This decides, part by part, where one conversation ends and
// what is worth coaching. Pure, so it can be tested: no audio, no network, no storage.
//  - A part with almost no words is silence or noise. It ends the conversation before it.
//  - A conversation that grows long is coached and a new one starts, so nothing waits for hours.
//  - A few words between two silences are not a conversation and are not coached.

export type LivePart = { text: string; words: number; sec: number };
export type LiveTalk = { text: string; words: number; sec: number };

export const EMPTY_TALK: LiveTalk = { text: '', words: 0, sec: 0 };
/** Fewer words than this in one part: silence, a cough, a door. */
export const MIN_PART_WORDS = 6;
/** A conversation shorter than this says too little to coach honestly. */
export const MIN_TALK_WORDS = 25;
/** A conversation is coached at the latest after this much speech. */
export const MAX_TALK_WORDS = 900;
export const MAX_TALK_SEC = 600;

const enough = (t: LiveTalk) => (t.words >= MIN_TALK_WORDS ? t : null);

/** Adds one heard part. Returns what to keep waiting, and a conversation when one just ended. */
export function addPart(open: LiveTalk, part: LivePart): { open: LiveTalk; talk: LiveTalk | null } {
  if (part.words < MIN_PART_WORDS) return { open: EMPTY_TALK, talk: enough(open) };
  const text = part.text.trim();
  const joined: LiveTalk = { text: open.text ? `${open.text} ${text}` : text, words: open.words + part.words, sec: open.sec + part.sec };
  if (joined.words >= MAX_TALK_WORDS || joined.sec >= MAX_TALK_SEC) return { open: EMPTY_TALK, talk: joined };
  return { open: joined, talk: null };
}

/** When the Live Coach is turned off: the conversation still open, if it is worth coaching. */
export const endTalk = (open: LiveTalk): LiveTalk | null => enough(open);
