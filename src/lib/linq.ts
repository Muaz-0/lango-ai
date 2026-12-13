import { Linking, Platform } from 'react-native';

/** The Lango iMessage line (Linq). People text it a voice note or a sentence and get coached. */
export const TEXT_NUMBER = process.env.EXPO_PUBLIC_LINQ_NUMBER || '+14152947507';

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
