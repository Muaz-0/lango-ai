// Car mode: the mistake cards, by voice alone. For each card the learner hears what they said, hears the right
// way, says it, and Lango checks it. This file holds what the coach says (in the language being learned, in
// short lines that are easy to follow at the wheel), which cards are asked, the few words the learner can say
// instead of an answer ("skip", "repeat", "stop"), and the check itself. The check is done on the phone from
// what was written down: no AI is asked, so a card costs one or two short transcriptions and nothing more.
// Pure, with no runtime imports, so the unit tests run it directly: callers pass in `statusOf` and `priority`
// from skills.ts and `checkFix` from words.ts.
import type { Learning, Skill, SkillStatus, Span } from './types';

/** Words to compare: no punctuation or case, Arabic vowel marks dropped (the same as src/lib/words.ts). */
const normWords = (text: string): string[] =>
  String(text || '').toLowerCase().normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u2019\u2018`]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);

export type CarLang = 'en' | 'ar' | 'fr' | 'es' | 'de';
export type CarCommand = 'skip' | 'repeat' | 'stop';

/** How many cards one drive asks at most. It ends by itself after them. */
export const CAR_MAX = 10;
/** A sentence longer than this is too much to keep in mind while driving. */
const MAX_WORDS = 12;
/** Tries at one card before it is left for another day. */
export const CAR_TRIES = 2;

type Lines = {
  /** Said once at the start, with the learner's first name when there is one. */
  intro: (name: string) => string;
  /** Before the learner's own recording is played. */
  youSaidThis: string;
  /** When there is no recording to play, the coach quotes the words. */
  youSaid: (quote: string) => string;
  sayIt: (fix: string) => string;
  again: (fix: string) => string;
  right: string[];
  /** Said instead of `right` at three right answers in a row. */
  streak: string;
  later: string;
  skipped: string;
  /** Nothing was heard: the coach says the sentence once more and listens again. */
  unheard: (fix: string) => string;
  /** Still nothing: this card is left and the next one comes. */
  unheardNext: string;
  /** Two cards in a row with nothing heard: the drive ends by itself. */
  endQuiet: string;
  /** Answers cannot be written down (no connection, a busy server): the drive ends by itself. */
  endTrouble: string;
  /** The person is back in the app after leaving it for a moment. */
  back: string;
  done: (right: number, of: number) => string;
  stopped: string;
  /** What the learner can say instead of an answer. The first of each is the one shown on the start screen. */
  commands: Record<CarCommand, string[]>;
};

const hi = (word: string, name: string) => (name ? `${word} ${name}. ` : '');

export const CAR_LINES: Record<CarLang, Lines> = {
  en: {
    intro: (n) => `${hi('Hi', n)}Car mode is on, and you do not need to touch anything. I say a sentence, and you say it back. Say skip to pass a card, or stop to end.`,
    youSaidThis: 'You said this.',
    youSaid: (q) => `You said: ${q}`,
    sayIt: (f) => `Say it like this: ${f}`,
    again: (f) => `Almost. Listen again: ${f}`,
    right: ['Yes, that is it.', 'Well done.', 'Exactly right.', 'Nice, you got it.'],
    streak: 'Three in a row. You are on a roll!',
    later: 'No problem. We will come back to this one.',
    skipped: 'Okay, next one.',
    unheard: (f) => `I did not hear you. Say: ${f}`,
    unheardNext: 'I still cannot hear you. Next one.',
    endQuiet: 'I cannot hear you, so we stop here. Your cards are saved. Drive safe.',
    endTrouble: 'I cannot check your answers right now, so we stop here. Drive safe.',
    back: 'Welcome back. Let us go on.',
    done: (r, n) => (r === n ? `That is all for this drive, and every one was right: ${r} of ${n}. Great driving, great speaking.` : `That is all for this drive. ${r} of ${n} right. Drive safe.`),
    stopped: 'Okay, stopping here. Drive safe.',
    commands: { skip: ['skip', 'next', 'pass'], repeat: ['repeat', 'again', 'say it again', 'one more time'], stop: ['stop', 'end', 'finish'] },
  },
  ar: {
    intro: (n) => `${hi('مرحبا', n)}وضع السيارة يعمل، ولا تحتاج أن تلمس أي شيء. أقول جملة وأنت تعيدها. قل التالي لتتخطى بطاقة، أو توقف لننهي.`,
    youSaidThis: 'أنت قلت هذا.',
    youSaid: (q) => `أنت قلت: ${q}`,
    sayIt: (f) => `قلها هكذا: ${f}`,
    again: (f) => `قريب. اسمع مرة ثانية: ${f}`,
    right: ['نعم، هكذا.', 'أحسنت.', 'صحيح تماما.', 'ممتاز، أتقنتها.'],
    streak: 'ثلاث صحيحة على التوالي. أنت رائع!',
    later: 'لا مشكلة. سنرجع لهذه لاحقا.',
    skipped: 'تمام، التالي.',
    unheard: (f) => `لم أسمعك. قل: ${f}`,
    unheardNext: 'ما زلت لا أسمعك. ننتقل للتالي.',
    endQuiet: 'لا أسمعك، لذلك نتوقف هنا. بطاقاتك محفوظة. قيادة آمنة.',
    endTrouble: 'لا أستطيع التحقق من إجاباتك الآن، لذلك نتوقف هنا. قيادة آمنة.',
    back: 'أهلا بعودتك. نكمل.',
    done: (r, n) => (r === n ? `هذا كل شيء لهذه الرحلة، وكلها صحيحة: ${r} من ${n}. قيادة رائعة وكلام رائع.` : `هذا كل شيء لهذه الرحلة. ${r} من ${n} صحيحة. قيادة آمنة.`),
    stopped: 'تمام، نتوقف هنا. قيادة آمنة.',
    commands: { skip: ['التالي', 'تخطي', 'تخطى'], repeat: ['أعد', 'كرر', 'مرة ثانية', 'مرة أخرى'], stop: ['توقف', 'قف', 'إنهاء', 'خلص'] },
  },
  fr: {
    intro: (n) => `${hi('Salut', n)}Le mode voiture est activé, et tu n'as rien à toucher. Je dis une phrase, et tu la répètes. Dis suivant pour passer une carte, ou stop pour arrêter.`,
    youSaidThis: 'Tu as dit ceci.',
    youSaid: (q) => `Tu as dit : ${q}`,
    sayIt: (f) => `Dis-le comme ça : ${f}`,
    again: (f) => `Presque. Écoute encore : ${f}`,
    right: ['Oui, c\'est ça.', 'Bien joué.', 'Tout à fait juste.', 'Super, tu l\'as.'],
    streak: 'Trois de suite. Tu es lancé !',
    later: 'Pas de souci. On y reviendra.',
    skipped: 'D\'accord, la suivante.',
    unheard: (f) => `Je ne t'ai pas entendu. Dis : ${f}`,
    unheardNext: 'Je ne t\'entends toujours pas. La suivante.',
    endQuiet: 'Je ne t\'entends pas, alors on s\'arrête là. Tes cartes sont enregistrées. Bonne route.',
    endTrouble: 'Je ne peux pas vérifier tes réponses pour le moment, alors on s\'arrête là. Bonne route.',
    back: 'Te revoilà. On continue.',
    done: (r, n) => (r === n ? `C'est tout pour ce trajet, et tout était juste : ${r} sur ${n}. Bravo, et bonne route.` : `C'est tout pour ce trajet. ${r} sur ${n} justes. Bonne route.`),
    stopped: 'D\'accord, on s\'arrête là. Bonne route.',
    commands: { skip: ['suivant', 'suivante', 'passe', 'passer'], repeat: ['répète', 'répéter', 'encore', 'encore une fois'], stop: ['stop', 'arrête', 'arrêter', 'terminer'] },
  },
  es: {
    intro: (n) => `${hi('Hola', n)}El modo coche está activado, y no tienes que tocar nada. Yo digo una frase y tú la repites. Di siguiente para saltar una tarjeta, o parar para terminar.`,
    youSaidThis: 'Dijiste esto.',
    youSaid: (q) => `Dijiste: ${q}`,
    sayIt: (f) => `Dilo así: ${f}`,
    again: (f) => `Casi. Escucha otra vez: ${f}`,
    right: ['Sí, así es.', 'Muy bien.', 'Exactamente.', 'Genial, lo tienes.'],
    streak: 'Tres seguidas. ¡Vas lanzado!',
    later: 'No pasa nada. Volveremos a esta.',
    skipped: 'Vale, la siguiente.',
    unheard: (f) => `No te oí. Di: ${f}`,
    unheardNext: 'Sigo sin oírte. La siguiente.',
    endQuiet: 'No te oigo, así que paramos aquí. Tus tarjetas están guardadas. Buen viaje.',
    endTrouble: 'Ahora no puedo comprobar tus respuestas, así que paramos aquí. Buen viaje.',
    back: 'Bienvenido de nuevo. Seguimos.',
    done: (r, n) => (r === n ? `Eso es todo por este viaje, y todas bien: ${r} de ${n}. Gran trabajo, y buen viaje.` : `Eso es todo por este viaje. ${r} de ${n} bien. Buen viaje.`),
    stopped: 'Vale, paramos aquí. Buen viaje.',
    commands: { skip: ['siguiente', 'saltar', 'salta', 'pasa'], repeat: ['repite', 'repetir', 'otra vez', 'de nuevo'], stop: ['parar', 'para', 'stop', 'terminar', 'alto'] },
  },
  de: {
    intro: (n) => `${hi('Hallo', n)}Der Automodus ist an, und du musst nichts anfassen. Ich sage einen Satz, und du sagst ihn nach. Sag weiter, um eine Karte zu überspringen, oder stopp, um aufzuhören.`,
    youSaidThis: 'Das hast du gesagt.',
    youSaid: (q) => `Du hast gesagt: ${q}`,
    sayIt: (f) => `Sag es so: ${f}`,
    again: (f) => `Fast. Hör noch einmal zu: ${f}`,
    right: ['Ja, genau so.', 'Gut gemacht.', 'Ganz richtig.', 'Super, du hast es.'],
    streak: 'Drei hintereinander. Du bist in Fahrt!',
    later: 'Kein Problem. Wir kommen darauf zurück.',
    skipped: 'Okay, die nächste.',
    unheard: (f) => `Ich habe dich nicht gehört. Sag: ${f}`,
    unheardNext: 'Ich höre dich immer noch nicht. Die nächste.',
    endQuiet: 'Ich höre dich nicht, darum hören wir hier auf. Deine Karten sind gespeichert. Gute Fahrt.',
    endTrouble: 'Ich kann deine Antworten gerade nicht prüfen, darum hören wir hier auf. Gute Fahrt.',
    back: 'Willkommen zurück. Weiter geht es.',
    done: (r, n) => (r === n ? `Das war alles für diese Fahrt, und alles war richtig: ${r} von ${n}. Stark, und gute Fahrt.` : `Das war alles für diese Fahrt. ${r} von ${n} richtig. Gute Fahrt.`),
    stopped: 'Okay, wir hören hier auf. Gute Fahrt.',
    commands: { skip: ['weiter', 'nächste', 'überspringen'], repeat: ['wiederholen', 'wiederhole', 'nochmal', 'noch einmal'], stop: ['stopp', 'stop', 'ende', 'aufhören', 'beenden'] },
  },
};

export const carLang = (target: string): CarLang => (target in CAR_LINES ? (target as CarLang) : 'en');

/** One card of a drive: a mistake the learner really made, and its correction. */
export type CarCard = { skillId: string; quote: string; fix: string; sessionId: string; span: Span | null };

const same = (a: string, b: string) => normWords(a).join(' ') === normWords(b).join(' ');

/**
 * The cards for one drive: the learner's own mistakes that are not mastered yet, the most pressing first, one
 * sentence each. Fillers are left out (they are not fixed by repeating a sentence), and so are sentences too
 * long to keep in mind at the wheel. Empty when there is nothing to practise: nothing is made up.
 */
export function carDeck(l: Learning | undefined, target: string, now: number, by: { statusOf: (s: Skill) => SkillStatus; priority: (s: Skill, now: number) => number }, max = CAR_MAX): CarCard[] {
  const out: { card: CarCard; p: number }[] = [];
  for (const s of l?.skills || []) {
    if (s.target !== target || s.category === 'filler' || by.statusOf(s) === 'mastered') continue;
    const e = s.examples.find((x) => {
      const n = normWords(x.fix || '').length;
      return !!x.quote && n >= 2 && n <= MAX_WORDS && !same(x.quote, x.fix) && !heardCommand(x.fix, target);
    });
    if (e) out.push({ card: { skillId: s.id, quote: e.quote, fix: e.fix, sessionId: e.sessionId, span: e.span ?? null }, p: by.priority(s, now) });
  }
  return out.sort((a, b) => b.p - a.p).slice(0, max).map((x) => x.card);
}

/** "skip", "repeat" or "stop" when that is all that was said (in the language being learned), otherwise null. */
export function heardCommand(heard: string, target: string): CarCommand | null {
  const said = normWords(heard).join(' ');
  if (!said || said.split(' ').length > 4) return null;
  const c = CAR_LINES[carLang(target)].commands;
  for (const k of ['stop', 'skip', 'repeat'] as const) if (c[k].some((w) => normWords(w).join(' ') === said)) return k;
  return null;
}

export type CarHeard = { kind: 'command'; command: CarCommand } | { kind: 'right' } | { kind: 'wrong'; /** They said the old mistake again. */ repeated: boolean };

/** What an answer was: one of the words above, the corrected sentence, or not yet. */
export function carJudge(card: Pick<CarCard, 'quote' | 'fix'>, heard: string, target: string, checkFix: (quote: string, fix: string, heard: string) => { passed: boolean; repeatedMistake: boolean }): CarHeard {
  const command = heardCommand(heard, target);
  if (command) return { kind: 'command', command };
  const c = checkFix(card.quote, card.fix, heard);
  return c.passed ? { kind: 'right' } : { kind: 'wrong', repeated: c.repeatedMistake };
}

/** About how long a drive of this many cards takes, in minutes (hearing two lines and saying one, with a retry now and then). */
export const carMinutes = (cards: number) => Math.max(1, Math.round((cards * 35) / 60));
