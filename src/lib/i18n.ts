// App language. The interface can be English, Arabic, French, Spanish or German. It is separate from the
// language being practiced (see target.ts). Text is looked up by its English wording, so anything
// missing simply shows in English.
import { Platform } from 'react-native';
import { DE } from './i18n-de';
import { ES } from './i18n-es';
import { FR } from './i18n-fr';

export type Lang = 'en' | 'ar' | 'fr' | 'es' | 'de';
export const LANGS: Lang[] = ['en', 'ar', 'fr', 'es', 'de'];
export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

let current: Lang = 'en';
export const setCurrentLang = (l: Lang) => { current = l; };
export const getLang = (): Lang => current;
export const isRTL = () => current === 'ar';

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
export const hasArabic = (s: string) => ARABIC.test(s);
/** True when Arabic letters outnumber Latin ones, so an English tip quoting one Arabic word stays English. */
export function mostlyArabic(s: string) {
  if (!ARABIC.test(s)) return false;
  const ar = (s.match(/[\u0621-\u064A\u066E-\u06D3\u0750-\u077F]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  return ar >= latin;
}

/** The phone or browser language, used until the person picks one. */
export function deviceLang(): Lang {
  try {
    const tag = Platform.OS === 'web'
      ? (typeof navigator !== 'undefined' ? navigator.language : '')
      : Intl.DateTimeFormat().resolvedOptions().locale;
    const code = String(tag || '').slice(0, 2).toLowerCase();
    return isLang(code) ? code : 'en';
  } catch {
    return 'en';
  }
}

type Vars = Record<string, string | number>;
const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

export function translate(lang: Lang, s: string, vars?: Vars) {
  const dict = lang === 'ar' ? AR : lang === 'fr' ? FR : lang === 'es' ? ES : lang === 'de' ? DE : null;
  const out = dict ? dict[s] ?? s : s;
  return fill(out, vars);
}

/** Translate with the current language. Safe to call anywhere, including outside components. */
export function tr(s: string, vars?: Vars) {
  return translate(current, s, vars);
}

/**
 * A language name inside a sentence ("Check my {language}"). French and Spanish write
 * language names in lower case there, unlike on a label. German keeps the capital.
 */
export function langInText(englishName: string, lang: Lang = current) {
  const s = translate(lang, englishName);
  return lang === 'fr' || lang === 'es' ? s.toLocaleLowerCase(lang) : s;
}

/** Short weekday letters, Sunday first, matching Date.getDay(). */
const DAY_LETTERS: Record<Lang, string[]> = {
  en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
  ar: ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'],
  fr: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
  es: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
  de: ['S', 'M', 'D', 'M', 'D', 'F', 'S'],
};
export const dayLetter = (day: number) => DAY_LETTERS[current][day] ?? '';

const MONTHS: Partial<Record<Lang, string[]>> = {
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
  de: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
};
/** Date and time in French, Spanish or German style (24 hour clock). Null for other languages. */
export function latinDate(d: Date): { date: string; time: string } | null {
  const months = MONTHS[current];
  if (!months) return null;
  return { date: `${d.getDate()}${current === 'de' ? '.' : ''} ${months[d.getMonth()]}`, time: `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` };
}

/** Icons that point "forward" are mirrored in Arabic. */
const MIRROR: Record<string, string> = {
  'chevron-forward': 'chevron-back',
  'chevron-back': 'chevron-forward',
  'arrow-forward': 'arrow-back',
  'arrow-back': 'arrow-forward',
  'arrow-forward-circle': 'arrow-back-circle',
  'arrow-forward-circle-outline': 'arrow-back-circle-outline',
};
export function dirIcon<T extends string>(name: T): T {
  return (current === 'ar' ? MIRROR[name] ?? name : name) as T;
}

/**
 * Space on the side where a line starts (the left in English, the right in Arabic).
 * Phones understand marginStart, but the web build pins it to the left, so pick the side here.
 */
export const startSpace = (n: number) => (current === 'ar' ? { marginRight: n } : { marginLeft: n });
export const startBorder = (width: number, color: string) =>
  current === 'ar' ? { borderRightWidth: width, borderRightColor: color } : { borderLeftWidth: width, borderLeftColor: color };
export const sidePadding = (startPad: number, endPad: number) =>
  current === 'ar' ? { paddingRight: startPad, paddingLeft: endPad } : { paddingLeft: startPad, paddingRight: endPad };

/** Keeps a phone number or code in reading order inside Arabic text. */
export const ltr = (s: string) => (current === 'ar' ? `\u200E${s}\u200E` : s);

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** Sunday first, matching Date.getDay(). */
export const AR_DAY_LETTERS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

export function arTime(d: Date) {
  const h = d.getHours();
  const h12 = h % 12 || 12;
  return `${h12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}
export function arDate(d: Date) {
  return `${d.getDate()} ${AR_MONTHS[d.getMonth()]}`;
}

export const AR: Record<string, string> = {
  // General
  'Lango AI': 'Lango AI',
  'Back': 'رجوع',
  'Cancel': 'إلغاء',
  'Delete': 'حذف',
  'Done': 'تم',
  'Try again': 'حاول مجدداً',
  'out of 10': 'من 10',
  'Today, {time}': 'اليوم، {time}',
  'Yesterday, {time}': 'أمس، {time}',
  'Getting your coach ready': 'نجهّز مدرّبك',
  'Something went wrong. Please try again.': 'حدث خطأ ما. حاول مجدداً.',
  'Copied to your clipboard. Paste it anywhere to share.': 'تم النسخ. الصقه في أي مكان لمشاركته.',
  'Speak smarter. Learn faster.': 'تحدّث بذكاء. تعلّم أسرع.',
  'Privacy policy': 'سياسة الخصوصية',
  'English': 'الإنجليزية',
  'العربية': 'العربية',
  'Language': 'اللغة',
  'App language': 'لغة التطبيق',

  // Contexts
  'Casual': 'يومي',
  'Professional': 'مهني',
  'Academic': 'أكاديمي',
  'Presentation': 'عرض تقديمي',

  // Tabs
  'Dashboard': 'الرئيسية',
  'Record': 'تسجيل',
  'Sessions': 'الجلسات',
  'Profile': 'حسابي',

  // Welcome
  'Talk like you normally do': 'تحدّث كما تتحدّث عادةً',
  'Record a real conversation or a quick practice answer.': 'سجّل محادثة حقيقية أو إجابة تدريبية سريعة.',
  'Get coached in seconds': 'احصل على ملاحظاتك خلال ثوانٍ',
  'Grammar, filler words, pronunciation and better phrasing.': 'القواعد، كلمات الحشو، النطق، وصياغة أفضل.',
  'Watch yourself improve': 'لاحظ تحسّنك',
  'Daily scores, streaks and the habits to fix next.': 'نتائج يومية، أيام متتالية، والعادات التي ستعمل عليها بعد ذلك.',
  'Turn daily conversations into fluency.': 'حوّل محادثاتك اليومية إلى طلاقة.',
  'Smarter than practice. Personal like a coach.': 'أذكى من مجرد تدريب، وشخصي كمدرّب خاص.',
  'What should we call you?': 'بماذا نناديك؟',
  'Your first name': 'اسمك الأول',
  'Where do you want to sound better?': 'أين تريد أن تتحدّث بشكل أفضل؟',
  'Start my first practice': 'ابدأ أول تدريب لي',
  'See a sample analysis first': 'شاهد مثالاً لتحليل أولاً',
  'Just looking? See a sample analysis': 'تتصفّح فقط؟ شاهد مثالاً لتحليل',
  'No account needed. Your history stays on this device.': 'لا حاجة لحساب. يبقى سجلّك على هذا الجهاز.',

  // Dashboard
  'Good morning': 'صباح الخير',
  'Good afternoon': 'مساء الخير',
  'Good evening': 'مساء الخير',
  'there': 'صديقي',
  '{n} day streak': 'أيام متتالية: {n}',
  'Start a practice session': 'ابدأ جلسة تدريب',
  'Words spoken today': 'كلمات نطقتها اليوم',
  '{n} session': 'جلسة واحدة',
  '{n} sessions': 'عدد الجلسات: {n}',
  'Avg Score: {avg}/10': 'متوسط النتيجة: {avg}/10',
  'Tap to start practicing': 'اضغط لتبدأ التدريب',
  'See a sample analysis': 'شاهد مثالاً لتحليل',
  'New here? See a sample analysis': 'جديد هنا؟ شاهد مثالاً لتحليل',
  'A real job interview answer, coached in seconds.': 'إجابة حقيقية في مقابلة عمل، مع ملاحظات خلال ثوانٍ.',
  "Today's Mistakes": 'أخطاء اليوم',
  'Filler Words': 'كلمات الحشو',
  'Grammar': 'القواعد',
  'Pronunciation': 'النطق',
  'Total mistakes today': 'مجموع أخطاء اليوم',
  'This Week': 'هذا الأسبوع',
  'words per day': 'كلمة في اليوم',
  'All Time': 'منذ البداية',
  'Words Spoken': 'كلمات منطوقة',
  'Total': 'المجموع',
  'Completed': 'مكتملة',
  'Avg Score': 'متوسط النتيجة',
  '{n} since day one': '{n} منذ اليوم الأول',
  'Keep going': 'واصل التقدّم',
  'Total Mistakes': 'مجموع الأخطاء',
  'Spotted and fixable': 'مكتشفة وقابلة للتصحيح',
  'See all': 'عرض الكل',
  'Recent': 'الأحدث',

  // Practice
  'Language to practice': 'اللغة التي تتدرّب عليها',
  'The language Lango listens to and corrects.': 'اللغة التي يستمع إليها Lango ويصحّحها.',
  'Menus and tips are shown in this language.': 'تظهر القوائم والنصائح بهذه اللغة.',
  'HOW TO SAY IT': 'طريقة النطق',
  'MEANING': 'المعنى',
  'Which language do you want to speak better?': 'أي لغة تريد أن تتحدّثها بشكل أفضل؟',
  'Fusha is understood everywhere. Dialects are what people speak every day.': 'الفصحى مفهومة في كل مكان، واللهجات هي ما يتحدّث به الناس كل يوم.',
  'Nice flow. Connect to the internet to get your grammar and vocabulary checked.': 'كلامك سلس. اتصل بالإنترنت لمراجعة القواعد والمفردات.',
  'Arabic': 'العربية',
  'Fusha (MSA)': 'الفصحى',
  'Egyptian': 'المصرية',
  'Levantine': 'الشامية',
  'Gulf': 'الخليجية',
  'Work, study, travel': 'العمل والدراسة والسفر',
  'Fusha or dialects': 'الفصحى أو اللهجات',
  'I am practicing my spoken {language} with Lango AI. It listens to how you talk and coaches you on grammar, filler words and pronunciation.{url}': 'أتدرّب على التحدّث باللغة {language} مع Lango AI. يستمع إلى طريقة كلامك ويدرّبك على القواعد وكلمات الحشو والنطق.{url}',
  'Record 30 seconds of {language} and get your first score.': 'سجّل 30 ثانية باللغة {language} واحصل على أول نتيجة لك.',
  'I scored {score}/10 on my {language} speaking practice with Lango AI{level}. {f} filler words and {g} grammar fixes to work on.{url}': 'حصلت على {score}/10 في تدريب المحادثة باللغة {language} مع Lango AI{level}. أمامي {f} من كلمات الحشو و{g} من تصحيحات القواعد لأعمل عليها.{url}',
  'French': 'الفرنسية',
  'Check my {language}': 'راجع لغتي {language}',
  'Analyzing your {language}...': 'نحلّل لغتك {language}...',
  'Coaching your {language}': 'تقييم لغتك {language}',
  'Tomorrow, talk for 60 seconds about your day in {language} without stopping.': 'غداً، تحدّث باللغة {language} عن يومك لمدة 60 ثانية دون توقّف.',
  'Travel, work, life': 'السفر والعمل والحياة',
  'Practice speaking English, Arabic, French, Spanish or German': 'تدرّب على التحدّث بالإنجليزية أو العربية أو الفرنسية أو الإسبانية أو الألمانية',
  'Spanish': 'الإسبانية',
  'German': 'الألمانية',
  'Germany, Austria, Switzerland': 'ألمانيا والنمسا وسويسرا',
  'Spain and Latin America': 'إسبانيا وأمريكا اللاتينية',
  'Practice': 'تدريب',
  'Talk naturally for 30 seconds or more. We will coach you after.': 'تحدّث بشكل طبيعي لمدة 30 ثانية أو أكثر، ثم نقدّم لك ملاحظاتنا.',
  'Conversation type': 'نوع المحادثة',
  'NEED AN IDEA?': 'تحتاج فكرة؟',
  'Another idea': 'فكرة أخرى',
  'Stop recording': 'أوقف التسجيل',
  'Start recording': 'ابدأ التسجيل',
  'Listening... tap to finish': 'أستمع إليك... اضغط للإنهاء',
  'Voice coaching is offline right now': 'التدريب الصوتي غير متاح حالياً',
  'Tap the mic and start talking': 'اضغط على الميكروفون وابدأ الحديث',
  'Open settings': 'فتح الإعدادات',
  'Type instead': 'اكتب بدلاً من ذلك',
  'Type or paste': 'اكتب أو الصق',
  'Check a message or email': 'راجع رسالة أو بريداً',
  'Try a sample': 'جرّب مثالاً',
  'See how coaching works': 'شاهد كيف يعمل التدريب',
  'Coach me over iMessage': 'درّبني عبر iMessage',
  'Voice note (iPhone) or text to {number}': 'رسالة صوتية (آيفون) أو نصية إلى {number}',
  'Job interview answer': 'إجابة في مقابلة عمل',
  'Weekend catch up': 'حديث عن عطلة نهاية الأسبوع',
  'Startup pitch': 'عرض لشركة ناشئة',
  'Recordings are used only to create your feedback and are not kept on our servers.': 'تُستخدم التسجيلات فقط لإعداد ملاحظاتك، ولا نحتفظ بها على خوادمنا.',
  'Lango needs microphone access to hear you practice.': 'يحتاج Lango إلى إذن الميكروفون ليسمعك وأنت تتدرّب.',
  'Your browser blocked the microphone. Allow it in the address bar and try again.': 'منع المتصفح الوصول إلى الميكروفون. اسمح به من شريط العنوان ثم حاول مجدداً.',
  'Could not start the microphone. Please try again.': 'تعذّر تشغيل الميكروفون. حاول مجدداً.',
  'The recording did not save. Please try again.': 'لم يُحفظ التسجيل. حاول مجدداً.',
  'Talk for at least {n} seconds so there is something to coach.': 'تحدّث لمدة {n} ثوانٍ على الأقل حتى يكون هناك ما نقيّمه.',
  'We could not hear enough speech. Try again a little closer to the mic.': 'لم نسمع كلاماً كافياً. حاول مجدداً واقترب قليلاً من الميكروفون.',
  'Recording stopped because you left the app. Tap the mic to try again.': 'توقّف التسجيل لأنك غادرت التطبيق. اضغط على الميكروفون لتحاول مجدداً.',
  'Recording paused. Tap stop to keep what you said.': 'توقّف التسجيل مؤقتاً. اضغط على زر الإيقاف لتحتفظ بما قلته.',

  // Server and connection messages
  'The AI coach is not connected in this build.': 'المدرّب الذكي غير متصل في هذه النسخة.',
  'That took too long. Check your connection and try again.': 'استغرق الأمر وقتاً طويلاً. تحقّق من اتصالك وحاول مجدداً.',
  'No connection to the coach. Check your internet and try again.': 'لا يوجد اتصال بالمدرّب. تحقّق من الإنترنت وحاول مجدداً.',
  'Say a little more so there is something to analyze.': 'قل المزيد قليلاً حتى يكون هناك ما نحلّله.',
  'Analysis service is busy.': 'خدمة التحليل مشغولة حالياً. حاول مجدداً.',
  'Transcription service is busy. Please try again.': 'خدمة تحويل الكلام إلى نص مشغولة. حاول مجدداً.',
  'Could not transcribe this recording.': 'تعذّر تحويل هذا التسجيل إلى نص.',
  'Recording is too short': 'التسجيل قصير جداً',
  'Recording is too long': 'التسجيل طويل جداً',
  'Missing audio': 'لا يوجد صوت في التسجيل',
  'Transcription is not configured': 'خدمة تحويل الكلام غير مفعّلة',
  'Nothing to read aloud.': 'لا يوجد نص للقراءة.',
  'The voice is busy. Please try again.': 'الصوت مشغول حالياً. حاول مجدداً.',
  'Please write a few words first.': 'اكتب بضع كلمات أولاً.',
  'Thanks! You have sent a lot just now. Please try again in a few minutes.': 'شكراً! لقد أرسلت الكثير للتو. حاول مجدداً بعد بضع دقائق.',
  'Could not send it right now. Please try again in a minute.': 'تعذّر الإرسال الآن. حاول مجدداً بعد دقيقة.',

  // Analyzing
  'Uploading your recording': 'جارٍ رفع تسجيلك',
  'Turning speech into text': 'تحويل الكلام إلى نص',
  'This usually takes a few seconds': 'يستغرق ذلك عادةً بضع ثوانٍ',

  // Result
  'Analysis': 'التحليل',
  'This session is no longer here': 'هذه الجلسة لم تعد موجودة',
  'Back to dashboard': 'العودة إلى الرئيسية',
  'Your Analysis': 'تحليلك',
  'Share result': 'مشاركة النتيجة',
  'Level {level}': 'المستوى {level}',
  'Excellent work': 'عمل ممتاز',
  'Nice job': 'أحسنت',
  'Good progress': 'تقدّم جيد',
  'Great start': 'بداية رائعة',
  '{n} words': '{n} كلمة',
  'Quick on-device check. Connect to the internet for full AI coaching.': 'فحص سريع على جهازك. اتصل بالإنترنت للحصول على تدريب كامل بالذكاء الاصطناعي.',
  'Fillers': 'كلمات حشو',
  'Score breakdown': 'تفاصيل النتيجة',
  'Fluency': 'الطلاقة',
  'Vocabulary': 'المفردات',
  'Clarity': 'الوضوح',
  'Say it better': 'قلها بشكل أفضل',
  'Hear it said naturally': 'استمع إليها بنطق طبيعي',
  'Hear the fix': 'استمع إلى التصحيح',
  'Grammar fixes': 'تصحيحات القواعد',
  'Filler words': 'كلمات الحشو',
  'Tip: when you feel a filler coming, close your mouth and pause for half a second. Pauses sound confident.': 'نصيحة: عندما تشعر أن كلمة حشو قادمة، أغلق فمك وتوقّف نصف ثانية. التوقّف يبدو واثقاً.',
  'Better word choices': 'اختيارات أفضل للكلمات',
  'What you did well': 'ما أحسنت فيه',
  'YOUR NEXT DRILL': 'تمرينك التالي',
  'Transcript': 'النص',
  'You said': 'ما قلته',
  'Sample': 'مثال',
  'You wrote': 'ما كتبته',
  'Practice again': 'تدرّب مرة أخرى',
  'Share my score': 'شارك نتيجتي',
  ' (level {level})': ' (المستوى {level})',
  ' Try it: {url}': ' جرّبه: {url}',
  'Report this feedback': 'الإبلاغ عن هذه الملاحظات',
  'Report this feedback?': 'الإبلاغ عن هذه الملاحظات؟',
  'Tell us the coach got something wrong or said something inappropriate. We use reports to improve Lango.': 'أخبرنا إن أخطأ المدرّب أو قال شيئاً غير لائق. نستخدم البلاغات لتحسين Lango.',
  'What is the problem?': 'ما المشكلة؟',
  'It is wrong': 'الملاحظات خاطئة',
  'It is inappropriate': 'محتوى غير لائق',
  'Thanks, we will look at this': 'شكراً، سنراجع ذلك',

  // Sessions
  '{n} practice session. Long press to delete.': 'جلسة تدريب واحدة. اضغط مطولاً للحذف.',
  '{n} practice sessions. Long press to delete.': 'عدد جلسات التدريب: {n}. اضغط مطولاً للحذف.',
  'Your practice history will show up here.': 'سيظهر سجل تدريبك هنا.',
  'No sessions yet': 'لا توجد جلسات بعد',
  'Start practicing': 'ابدأ التدريب',
  'Delete this session?': 'حذف هذه الجلسة؟',
  'This removes it from your history.': 'سيؤدي هذا إلى إزالتها من سجلّك.',
  'fillers': 'حشو',
  'grammar': 'قواعد',
  'pron.': 'نطق',

  // Mistakes
  'Words or sounds used to fill pauses in speech': 'كلمات أو أصوات تملأ فترات التوقّف في الكلام',
  'Grammar Errors': 'أخطاء القواعد',
  'Grammatical mistakes in your speech': 'أخطاء نحوية في كلامك',
  'Words that were hard to understand': 'كلمات كان فهمها صعباً',
  'Word Choice': 'اختيار الكلمات',
  'Places where a better word would shine': 'مواضع تتألّق فيها كلمة أفضل',
  'Total occurrences': 'إجمالي التكرار',
  'Today': 'اليوم',
  'All time': 'كل الأوقات',
  'Top Issues ({n})': 'أبرز المشكلات ({n})',
  'Nothing here yet': 'لا شيء هنا بعد',
  'Clean so far. Keep practicing to stay that way.': 'لا أخطاء حتى الآن. واصل التدريب لتبقى كذلك.',
  'Record your first practice to see your patterns.': 'سجّل أول تدريب لترى أنماطك.',
  'Try: {better}': 'جرّب: {better}',

  // Write
  'Paste a message, an email, or write what you want to say. Lango will check it like a coach.': 'الصق رسالة أو بريداً إلكترونياً، أو اكتب ما تريد قوله. سيراجعه Lango كمدرّب.',
  'Clear': 'مسح',
  'Write at least 5 words': 'اكتب 5 كلمات على الأقل',
  'Or start from a sample': 'أو ابدأ من مثال',
  'Use': 'استخدم',

  // Profile
  'Tap your name to edit': 'اضغط على اسمك لتعديله',
  'Your name': 'اسمك',
  'Day streak': 'أيام متتالية',
  'Avg score': 'متوسط النتيجة',
  'Practice goal': 'هدف التدريب',
  'Text your coach': 'راسل مدرّبك',
  'Text {number} any sentence to get it corrected. On iPhone, send a voice note and get a spoken reply.': 'أرسل أي جملة إلى {number} لتصحيحها. على الآيفون، أرسل رسالة صوتية واحصل على رد صوتي.',
  'Settings': 'الإعدادات',
  'More': 'المزيد',
  'Invite a friend': 'ادعُ صديقاً',
  'Practice together and keep each other going': 'تدرّبوا معاً وشجّعوا بعضكم',
  'Show the welcome tour': 'عرض الجولة التعريفية',
  'See what Lango can do': 'اكتشف ما يستطيع Lango فعله',
  'AI coach': 'المدرّب الذكي',
  'Checking connection...': 'جارٍ التحقق من الاتصال...',
  'Online and ready': 'متصل وجاهز',
  'Offline right now. Quick checks still work.': 'غير متصل حالياً. الفحص السريع ما زال يعمل.',
  'Not connected in this build. Quick checks still work.': 'غير متصل في هذه النسخة. الفحص السريع ما زال يعمل.',
  'What Lango sends, and what it never keeps': 'ما يرسله Lango، وما لا يحتفظ به أبداً',
  'Erase my data': 'امسح بياناتي',
  'Delete your profile and all sessions on this device': 'احذف ملفك وكل الجلسات على هذا الجهاز',
  'Erase everything?': 'مسح كل شيء؟',
  'This deletes your profile and every session on this device. It cannot be undone.': 'سيؤدي هذا إلى حذف ملفك وكل جلسة على هذا الجهاز. لا يمكن التراجع عن ذلك.',
  'Erase': 'مسح',
  'Help us improve': 'ساعدنا على التحسّن',
  'Send feedback': 'أرسل رأيك',
  'Ideas, problems or praise. We read every message.': 'أفكار أو مشكلات أو إشادة. نقرأ كل رسالة.',
  'Speak smarter. Learn faster. Version {v}': 'تحدّث بذكاء. تعلّم أسرع. الإصدار {v}',

  // Voice
  'Listen': 'استمع',
  'Stop': 'إيقاف',
  'Loading voice': 'جارٍ تحميل الصوت',
  'Voice on': 'الصوت يعمل',
  'Voice off': 'الصوت متوقف',
  'Voice coach': 'المدرّب الصوتي',
  'Hear your corrections read aloud': 'استمع إلى تصحيحاتك بصوت مسموع',
  'Corrections stay silent': 'التصحيحات بدون صوت',

  // Consent
  'Before Lango coaches you': 'قبل أن يبدأ Lango تدريبك',
  'To create your feedback, Lango sends your recording or text over a secure connection to Groq, Nebius and Shelled AI, the AI services that power the coach. Lango does not keep it on its servers, and your history stays on this device. You can read the full privacy policy in Profile.':
    'لإعداد ملاحظاتك، يرسل Lango تسجيلك أو نصّك عبر اتصال آمن إلى Groq وNebius وShelled AI، خدمات الذكاء الاصطناعي التي تشغّل المدرّب. لا يحتفظ Lango به على خوادمه، ويبقى سجلّك على هذا الجهاز. يمكنك قراءة سياسة الخصوصية كاملة في صفحة حسابي.',
  'Not now': 'ليس الآن',
  'I agree': 'أوافق',

  // Feedback
  'Idea': 'فكرة',
  'Problem': 'مشكلة',
  'Something I love': 'شيء أحببته',
  'Thank you!': 'شكراً لك!',
  'We read every message, and we will reply to you by email.': 'نقرأ كل رسالة، وسنرد عليك عبر البريد الإلكتروني.',
  'We read every message. It helps us make Lango better.': 'نقرأ كل رسالة، وهذا يساعدنا على تحسين Lango.',
  'Tell us what to improve, what went wrong, or what you enjoy. It goes straight to the Lango team.': 'أخبرنا بما يجب تحسينه، أو بما لم يعمل، أو بما أعجبك. تصل رسالتك مباشرة إلى فريق Lango.',
  'What happened? What did you expect?': 'ماذا حدث؟ وماذا كنت تتوقع؟',
  'What do you like most?': 'ما الذي أعجبك أكثر؟',
  'What would make Lango better for you?': 'ما الذي سيجعل Lango أفضل لك؟',
  'Your feedback': 'رأيك',
  'Your email (optional, if you would like a reply)': 'بريدك الإلكتروني (اختياري، إن أردت رداً)',
  'Your email, optional': 'بريدك الإلكتروني، اختياري',
  'That email does not look right.': 'يبدو أن هذا البريد غير صحيح.',
  'Sending...': 'جارٍ الإرسال...',
  'We only use your email to reply to this message.': 'نستخدم بريدك فقط للرد على هذه الرسالة.',
  'Could not send it. Please try again.': 'تعذّر الإرسال. حاول مجدداً.',
  'That sounded like {heard}, but you are practicing {language}.': 'بدا هذا كأنه {heard}، لكنك تتدرّب على {language}.',
  'That did not sound like {language}. Check the language to practice above, then try again.': 'لم يبدُ هذا كأنه {language}. تأكّد من لغة التدريب في الأعلى ثم حاول مجدداً.',
  'Practice {language}': 'تدرّب على {language}',
  'Keep {language}': 'أبقِ {language}',
  'We cannot hear you yet. Check your microphone, or move a little closer.': 'لا نسمعك بعد. تحقّق من الميكروفون أو اقترب قليلاً.',
  'Close': 'إغلاق',
  'Send': 'إرسال',
  'How is Lango working for you?': 'كيف تجد Lango حتى الآن؟',
  'How was your first session?': 'كيف كانت جلستك الأولى؟',
  'Help us improve Lango. Your rating goes only to our small team.': 'ساعدنا في تحسين Lango. تقييمك يصل إلى فريقنا الصغير فقط.',
  '1 star': 'نجمة واحدة',
  '{n} stars': '{n} نجوم',
  'What should we improve? (optional)': 'ما الذي يجب أن نحسّنه؟ (اختياري)',
  'This helps us make Lango better.': 'هذا يساعدنا على جعل Lango أفضل.',
  'The coach is busy. Please try again.': 'المدرّب مشغول الآن. حاول مجدداً.',
  'Live coach': 'المدرّب المباشر',
  'FREE BETA': 'تجريبي مجاني',
  'Have a real conversation out loud. Your coach checks your level, talks with you, and fixes grammar and pronunciation as you go.': 'خُض محادثة حقيقية بصوتك. يقيس مدرّبك مستواك ويتحدث معك ويصحّح القواعد والنطق أثناء الحديث.',
  'Pick your coach': 'اختر مدرّبك',
  'Your last level check: {level}. Your coach will talk at this level.': 'نتيجة آخر اختبار مستوى: {level}. سيتحدث مدرّبك معك بهذا المستوى.',
  'Start talking': 'ابدأ الحديث',
  'Check my level again': 'أعد اختبار مستواي',
  'Check my level and start': 'اختبر مستواي وابدأ',
  'Three short questions, about one minute.': 'ثلاثة أسئلة قصيرة، نحو دقيقة واحدة.',
  'Level check: question {n} of {total}': 'اختبار المستوى: السؤال {n} من {total}',
  'Talking at level {level}': 'الحديث بمستوى {level}',
  'Level check done': 'انتهى اختبار المستوى',
  'Conversation summary': 'ملخص المحادثة',
  'Finish': 'إنهاء',
  '{name} is thinking...': '{name} يفكّر...',
  'Your level: {level}': 'مستواك: {level}',
  'What you do well': 'ما تجيده',
  'What to work on': 'ما تحتاج إلى تحسينه',
  'Start the conversation': 'ابدأ المحادثة',
  'Nice talking with you!': 'سعدت بالحديث معك!',
  'What went well': 'ما أحسنت فيه',
  'Practice next': 'تدرّب عليه لاحقاً',
  'Useful phrases': 'عبارات مفيدة',
  'New conversation': 'محادثة جديدة',
  'Speak instead': 'تحدّث بدلاً من الكتابة',
  'Type your answer': 'اكتب إجابتك',
  'Better': 'الأفضل',
  'More natural': 'أكثر طبيعية',
  'Say it clearly': 'انطقها بوضوح',
  'Lango needs the microphone to hear you. You can also type instead.': 'يحتاج Lango إلى الميكروفون ليسمعك. يمكنك الكتابة بدلاً من ذلك.',
  'Could not start the microphone. You can type instead.': 'تعذّر تشغيل الميكروفون. يمكنك الكتابة بدلاً من ذلك.',
  'That was very short. Hold on a moment longer next time.': 'كان التسجيل قصيراً جداً. تحدّث لفترة أطول قليلاً في المرة القادمة.',
  'Tap to send': 'اضغط للإرسال',
  'Listening back...': 'جارٍ فهم كلامك...',
  'Tap to talk': 'اضغط للتحدث',
  'Talk': 'تحدّث',
  'Calm and clear': 'هادئة وواضحة',
  'Easygoing and funny': 'مرح وبسيط',
  'Patient and kind': 'صبورة ولطيفة',
  'Direct and focused': 'مباشر ومركّز',
  'Beginner': 'مبتدئ',
  'Elementary': 'أساسي',
  'Intermediate': 'متوسط',
  'Upper intermediate': 'فوق المتوسط',
  'Advanced': 'متقدم',
  'Near native': 'قريب من الناطق الأصلي',
  'Home': 'الرئيسية',
  'Check what I said before sending': 'راجع ما قلته قبل الإرسال',
  'You can fix any word the app heard wrong, then send it.': 'يمكنك تصحيح أي كلمة سمعها التطبيق خطأ، ثم إرسالها.',
  'What you say goes to your coach right away.': 'ما تقوله يصل إلى مدرّبك مباشرة.',
  'Is this what you said?': 'هل هذا ما قلته؟',
  'Practice your fixes': 'تدرّب على تصحيحاتك',
  'Say your corrected sentences out loud until they stick.': 'قل جملك المصحّحة بصوت عالٍ حتى تثبت في ذهنك.',
  'Your words are kept below. Tap Send to try again.': 'كلماتك محفوظة في الأسفل. اضغط إرسال للمحاولة مرة أخرى.',
  'Your conversation summary is ready.': 'ملخص محادثتك جاهز.',
  'Your conversation with {name} is still here.': 'محادثتك مع {name} ما زالت هنا.',
  'See the summary': 'اعرض الملخص',
  'Continue the conversation': 'أكمل المحادثة',
  'Start a new conversation': 'ابدأ محادثة جديدة',
  'Ideas for your answer': 'أفكار لإجابتك',
  'Finding ideas...': 'نبحث عن أفكار...',
  'Could not get ideas. Tap to try again.': 'تعذّر جلب الأفكار. اضغط للمحاولة مرة أخرى.',
  'Say one of these out loud, change it, or answer your own way.': 'قل إحداها بصوت عالٍ، أو غيّرها، أو أجب بطريقتك.',
  'Saved to your sessions. Your words and fixes now count in your progress.': 'حُفظت في جلساتك. كلماتك وتصحيحاتك تُحسب الآن في تقدّمك.',
  'See the full report': 'اعرض التقرير الكامل',
  'Listen slowly': 'استمع ببطء',
  'Slow': 'ببطء',
  'Type': 'اكتب',
  'Help me answer': 'ساعدني في الإجابة',
  'Help me': 'ساعدني',
  'No grammar fixes to practice yet': 'لا توجد تصحيحات نحوية للتدرّب عليها بعد',
  'Record a practice or talk with your coach. Every fix you get will show up here to practice.': 'سجّل تمرينًا أو تحدّث مع مدرّبك. كل تصحيح تحصل عليه سيظهر هنا لتتدرّب عليه.',
  'Fix {n} of {total}': 'التصحيح {n} من {total}',
  'YOU SAID': 'قلتَ',
  'NOW SAY IT RIGHT': 'الآن قلها بشكل صحيح',
  'Say it in {language}.': 'قلها باللغة {language}.',
  'You said it right!': 'قلتها بشكل صحيح!',
  'Almost there. Try once more.': 'اقتربت. حاول مرة أخرى.',
  'WE HEARD': 'سمعنا',
  'Next fix': 'التصحيح التالي',
  'Skip': 'تخطَّ',
  'Practice done!': 'انتهى التمرين!',
  'You said {n} of {total} fixes right.': 'قلت {n} من {total} تصحيحات بشكل صحيح.',
  'Saying the right form out loud a few times is how it starts to come out on its own.': 'قول الصيغة الصحيحة بصوت عالٍ عدة مرات يجعلها تخرج منك تلقائيًا.',
  'Checking...': 'جارٍ التحقق...',
  'Tap to check': 'اضغط للتحقق',
  'Tap the mic and say the right version': 'اضغط على الميكروفون وقل الصيغة الصحيحة',
  'Practice them': 'تدرّب عليها',
  'Talk again': 'تحدّث مرة أخرى',
  'Slower voice': 'صوت أبطأ',
  'Sentences are read a little slower': 'تُقرأ الجمل أبطأ قليلًا',
  'Sentences are read at normal speed': 'تُقرأ الجمل بسرعة عادية',
  'Tap the text to fix a word we heard wrong, or send it as it is.': 'اضغط على النص لتصحيح كلمة سمعناها خطأ، أو أرسله كما هو.',
  'What we heard': 'ما سمعناه',
  'Record again': 'سجّل مرة أخرى',
  'Discard': 'تجاهل',
  'Send, and always send right away from now on': 'أرسل، وأرسل مباشرة دائماً من الآن',
  'Watch the 1 minute tour': 'شاهد جولة الدقيقة الواحدة',
  'Off': 'إيقاف',
  'Translate': 'ترجمة',
  'Translation off': 'الترجمة متوقفة',
  'Translate this message': 'ترجم هذه الرسالة',
  'Translating...': 'جارٍ الترجمة...',
  'Could not translate. Tap to try again.': 'تعذّرت الترجمة. اضغط للمحاولة مرة أخرى.',
  'Lango AI in one minute': 'Lango AI في دقيقة واحدة',
  'A quick look at everything you can do': 'نظرة سريعة على كل ما يمكنك فعله',
  'Start using Lango': 'ابدأ استخدام Lango',
  'Pause': 'إيقاف مؤقت',
  'Play': 'تشغيل',
  'Watch again': 'شاهد مرة أخرى',
  'A short video of everything Lango does': 'فيديو قصير عن كل ما يقدّمه Lango',

  // On-device check (used when the AI is offline)
  "Use 'have', not 'of'": "استخدم 'have' وليس 'of'",
  "It sounds like 'of' but the verb is 'have'.": "تبدو مثل 'of' لكن الفعل هو 'have'.",
  "Use 'doesn't' with he, she, it": "استخدم 'doesn't' مع he و she و it",
  'Third person singular takes does.': "ضمير الغائب المفرد يأخذ 'does'.",
  "Use 'has' with he, she, it": "استخدم 'has' مع he و she و it",
  'Third person singular takes has.': "ضمير الغائب المفرد يأخذ 'has'.",
  "Use 'am' with I": "استخدم 'am' مع I",
  "'I' always pairs with 'am'.": "يأتي 'I' دائماً مع 'am'.",
  "Use 'were' with we, you, they": "استخدم 'were' مع we و you و they",
  'Plural subjects take were.': "الفاعل الجمع يأخذ 'were'.",
  'Double comparative': 'مقارنة مكرّرة',
  "The word is already comparative, drop 'more'.": "الكلمة تفيد المقارنة أصلاً، احذف 'more'.",
  'Use the base verb after do or did': 'استخدم الفعل في صيغته الأساسية بعد do أو did',
  "After 'did' or 'don't', the verb stays in its base form.": "بعد 'did' أو 'don't' يبقى الفعل في صيغته الأساسية.",
  "Use 'for' with a length of time": "استخدم 'for' مع مدة زمنية",
  "'Since' needs a starting point, 'for' needs a duration.": "'Since' تحتاج نقطة بداية، و'for' تحتاج مدة.",
  "'Discuss' needs no 'about'": "'Discuss' لا تحتاج 'about'",
  'You discuss something, not about something.': "نقول discuss something وليس discuss about something.",
  "Say 'explain to me'": "قل 'explain to me'",
  "'Explain' needs 'to' before the person.": "'Explain' تحتاج 'to' قبل الشخص.",
  'Uncountable noun': 'اسم غير معدود',
  'This noun has no plural form.': 'هذا الاسم ليس له صيغة جمع.',
  "'People' is already plural": "'People' جمع أصلاً",
  "Use 'people' for more than one person.": "استخدم 'people' لأكثر من شخص.",
  "Capitalize 'I'": "اكتب 'I' بحرف كبير",
  "'I' is always a capital letter.": "يُكتب 'I' دائماً بحرف كبير.",
  "Use 'an' before a vowel sound": "استخدم 'an' قبل صوت متحرك",
  "'An' goes before words that start with a vowel sound.": "تأتي 'an' قبل الكلمات التي تبدأ بصوت متحرك.",
  "Use 'a' before a consonant sound": "استخدم 'a' قبل صوت ساكن",
  "'A' goes before words that start with a consonant sound.": "تأتي 'a' قبل الكلمات التي تبدأ بصوت ساكن.",
  'One strong word sounds more natural than very + weak word.': 'كلمة واحدة قوية أكثر طبيعية من very مع كلمة ضعيفة.',
  'A stronger single word is more expressive.': 'كلمة واحدة أقوى تعبّر بشكل أفضل.',
  'Sounds more precise and confident.': 'تبدو أدق وأكثر ثقة.',
  'Naming the exact thing makes you sound clearer.': 'تسمية الشيء بدقة تجعل كلامك أوضح.',
  "Fine with friends, but 'going to' sounds more polished.": "مقبولة مع الأصدقاء، لكن 'going to' تبدو أرقى.",
  "Fine with friends, but 'want to' sounds more polished.": "مقبولة مع الأصدقاء، لكن 'want to' تبدو أرقى.",
  "'Return' already means go back.": "'Return' تعني go back أصلاً.",
  "'Repeat' already means do again.": "'Repeat' تعني do again أصلاً.",
  'Your sentences were grammatically solid.': 'كانت جملك سليمة نحوياً.',
  'You kept a smooth flow with very few fillers.': 'حافظت على كلام سلس مع القليل جداً من كلمات الحشو.',
  'You used a nice variety of words.': 'استخدمت مجموعة جميلة ومتنوعة من الكلمات.',
  'You kept talking with confidence for a good stretch.': 'واصلت الحديث بثقة لمدة جيدة.',
  'You showed up and practiced, which is how fluency is built.': 'حضرت وتدرّبت، وهكذا تُبنى الطلاقة.',
  'Strong session.': 'جلسة قوية.',
  'Good effort.': 'مجهود جيد.',
  'A solid start.': 'بداية متينة.',
  'Your most used filler was "{word}" ({count}x), so that is the habit to work on next.': 'أكثر كلمة حشو استخدمتها كانت "{word}" ({count} مرات)، وهذه هي العادة التي ستعمل عليها بعد ذلك.',
  'Focus on the grammar fixes below and you will hear the difference fast.': 'ركّز على تصحيحات القواعد أدناه وستلاحظ الفرق بسرعة.',
  'Keep practicing longer answers to stretch your range.': 'تدرّب على إجابات أطول لتوسّع قدراتك.',
  'Tomorrow, talk for 60 seconds about your day and replace every "{word}" with a short silent pause.': 'غداً، تحدّث لمدة 60 ثانية عن يومك واستبدل كل "{word}" بوقفة قصيرة صامتة.',
  'Tomorrow, describe your favorite place for 60 seconds without stopping.': 'غداً، صِف مكانك المفضّل لمدة 60 ثانية دون توقف.',
  'Here is your breakdown.': 'إليك تفاصيل أدائك.',

  // Desktop web page
  'Instant coaching on grammar, fillers and pronunciation': 'ملاحظات فورية على القواعد وكلمات الحشو والنطق',
  'Daily scores and streaks that show your progress': 'نتائج يومية وأيام متتالية تُظهر تقدّمك',
  'QR code to open Lango AI on your phone': 'رمز QR لفتح Lango AI على هاتفك',
  'Try it right here, or scan to open on your phone.': 'جرّبه هنا مباشرة، أو امسح الرمز لفتحه على هاتفك.',
  'See a sample analysis now': 'شاهد مثالاً لتحليل الآن',
  'No signup and nothing to install. On a phone, use Add to Home Screen to keep it like an app.': 'لا تسجيل ولا تثبيت. على الهاتف، استخدم "إضافة إلى الشاشة الرئيسية" ليبقى كتطبيق.',
  'Android app (APK)': 'تطبيق أندرويد (APK)',
  'No app needed. Send a voice note (iPhone) or a text to': 'لا حاجة لتطبيق. أرسل رسالة صوتية (آيفون) أو نصية إلى',
  'Lango replies in iMessage with your score, fixes and a better way to say it.': 'يرد Lango عبر iMessage بنتيجتك وتصحيحاتك وطريقة أفضل لقولها.',
};
