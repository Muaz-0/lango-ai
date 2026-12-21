// A strength must never praise something the same analysis counts as a mistake: a filler word that
// was counted, or a sentence that was corrected. The prompt asks for this; this check makes sure.
// No runtime imports, so the unit tests can run it directly.

const norm = (s: string) => String(s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();

// "Filler words" in the five app languages, to catch "nice use of fillers" without quoting one.
const FILLER_TALK = /\b(filler|fillers|filler words?|hesitation words?|mots? de remplissage|tics? de langage|muletillas?|palabras? de relleno|f(ü|ue)llw(ö|oe)rter|f(ü|ue)llwort)\b|حشو|كلمات الحشو/i;

/** Words or phrases inside quotes in a sentence: "um", 'like', «euh», “äh”. */
function quoted(s: string): string[] {
  const out: string[] = [];
  const re = /["“”«»„'‘’]([^"“”«»„'‘’]{1,60})["“”«»„'‘’]/g;
  let m;
  while ((m = re.exec(s))) out.push(norm(m[1]));
  return out.filter(Boolean);
}

/**
 * The strengths that do not contradict the analysis. `fillers` are the filler words that were counted
 * (count above zero); `mistakes` are the quotes of corrected sentences.
 */
export function honestStrengths(strengths: string[], fillers: string[], mistakes: string[]): string[] {
  const fill = new Set(fillers.map(norm).filter(Boolean));
  const wrong = mistakes.map(norm).filter((q) => q.length >= 3);
  return strengths.filter((s) => {
    if (fill.size && FILLER_TALK.test(s)) return false;
    for (const q of quoted(s)) {
      if (fill.has(q)) return false;
      if (wrong.some((w) => w.includes(q) && q.length >= 3)) return false;
    }
    const plain = norm(s);
    if (wrong.some((w) => w.length >= 12 && plain.includes(w))) return false;
    return true;
  });
}
