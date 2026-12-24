import { Linking, Platform } from 'react-native';

/**
 * Off since 24 December 2026: the Linq trial number stopped answering, so the app must not offer it.
 * To turn the iMessage coach back on, set this to true and put the working number in
 * EXPO_PUBLIC_LINQ_NUMBER (or below). Every place that shows the number hides itself while this is empty.
 */
const LINE_IS_LIVE: boolean = false;

/** The Lango iMessage line (Linq). People text it a voice note or a sentence and get coached. */
export const TEXT_NUMBER = LINE_IS_LIVE ? process.env.EXPO_PUBLIC_LINQ_NUMBER || '+14152947507' : '';

/** +14152947507 becomes +1 (415) 294-7507 */
export function prettyNumber(n = TEXT_NUMBER) {
  const m = n.replace(/[^\d+]/g, '').match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : n;
}

/** Opens Messages with the Lango number and a first message ready to send. */
export function openTextCoach(body = 'Hi Lango') {
  if (!TEXT_NUMBER) return;
  const sep = Platform.OS === 'ios' ? '&' : '?';
  Linking.openURL(`sms:${TEXT_NUMBER}${sep}body=${encodeURIComponent(body)}`).catch(() => {});
}
