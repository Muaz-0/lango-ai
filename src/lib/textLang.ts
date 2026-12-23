// Which language a typed text is in, on the device and without a network call, so a text in the wrong
// language is caught before it is sent and scored. It only answers when it is sure: learners make
// mistakes, so a doubtful text is let through (null) rather than blocked.
// No runtime imports, so the unit tests can run it directly.

export type TextLang = 'en' | 'ar' | 'fr' | 'es' | 'de' | 'other';

// Short words that are common in one of the four Latin-script languages and rare in the other three.
// Words shared between two of them (la, de, que, un, en, se, a) are left out on purpose.
const WORDS: Record<'en' | 'fr' | 'es' | 'de', string[]> = {
  en: ['the', 'and', 'is', 'are', 'was', 'were', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'to', 'of', 'in', 'that', 'this', 'with', 'for', 'have', 'has', 'not', 'but', 'my', 'your', 'what', 'do', 'does', 'did', 'will', 'would', 'be', 'at', 'on', 'am', 'been', 'from', 'about', 'because', 'very', 'yesterday', 'today'],
  fr: ['le', 'les', 'des', 'est', 'et', 'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'une', 'du', 'pas', 'qui', 'dans', 'pour', 'avec', 'sur', 'mais', 'ce', 'cette', 'suis', 'sont', "j'ai", "c'est", 'au', 'aux', 'mon', 'ma', 'mes', 'très', 'été', 'avoir', 'être', 'aussi', 'hier', 'parce'],
  es: ['el', 'los', 'las', 'es', 'y', 'yo', 'tú', 'usted', 'una', 'del', 'por', 'para', 'con', 'pero', 'muy', 'está', 'estoy', 'son', 'soy', 'mi', 'mis', 'también', 'como', 'hay', 'lo', 'fue', 'tengo', 'ayer', 'porque', 'cuando', 'mucho', 'nosotros', 'ellos'],
  de: ['der', 'die', 'das', 'und', 'ist', 'ich', 'du', 'er', 'wir', 'ihr', 'nicht', 'ein', 'eine', 'zu', 'mit', 'auf', 'für', 'aber', 'auch', 'dem', 'den', 'bin', 'sind', 'war', 'haben', 'hat', 'mein', 'meine', 'im', 'wie', 'noch', 'gestern', 'heute', 'weil', 'sehr', 'habe'],
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Set(v)])) as Record<keyof typeof WORDS, Set<string>>;
// Letters that belong to one language only.
const MARKS: Record<keyof typeof WORDS, RegExp> = { en: /(?!)/g, fr: /[çèêàùœâîôë]/g, es: /[ñ¿¡]/g, de: /[ßäöü]/g };

/**
 * The language of a typed text: 'en', 'ar', 'fr', 'es' or 'de'; 'other' for a different script
 * (Cyrillic, Chinese and so on); null when the text is too short or the guess is not clear.
 */
export function detectTextLang(text: string): TextLang | null {
  const s = String(text || '');
  const arabic = (s.match(/[\u0600-\u06FF\u0750-\u077F]/g) || []).length;
  const latin = (s.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
  const otherScript = (s.match(/[\u0400-\u04FF\u0590-\u05FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]/g) || []).length;
  const letters = arabic + latin + otherScript;
  if (letters < 12) return null;
  if (arabic / letters > 0.6) return 'ar';
  if (otherScript / letters > 0.6) return 'other';
  if (latin / letters < 0.6) return null;

  const words = s.toLowerCase().replace(/[’]/g, "'").match(/[a-z\u00C0-\u024F']+/g) || [];
  if (words.length < 5) return null;
  const lower = s.toLowerCase();
  const score = (Object.keys(SETS) as (keyof typeof WORDS)[]).map((k) => {
    // Different marker words, not repeats: "el el el" is one signal, not three.
    let n = new Set(words.filter((w) => SETS[k].has(w))).size;
    n += Math.min(3, (lower.match(MARKS[k]) || []).length);
    return { k, n };
  }).sort((a, b) => b.n - a.n);
  const [best, second] = score;
  // Sure enough: at least three different signals, and clearly ahead of the next language.
  if (best.n >= 3 && best.n >= second.n * 2) return best.k;
  return null;
}

/** True when a typed text is clearly not in the language being practiced. */
export function textMismatch(text: string, target: string): TextLang | null {
  const d = detectTextLang(text);
  if (!d || d === target) return null;
  // Arabic learners sometimes type Arabic in Latin letters ("ana bahib"); only a clear European language counts.
  return d;
}
