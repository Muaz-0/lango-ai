import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Switch, TextInput, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RecordingPresets } from 'expo-audio';
import { useMic } from '@/lib/useMic';
import { grow } from '@/lib/recorderMeter';
import { Button, Card, Collapse, Screen, T, fmtTime, inputText, tap } from '@/components/ui';
import { TargetPicker } from '@/components/TargetPicker';
import { RatingPrompt, useRatingPrompt } from '@/components/RatingPrompt';
import { ListenButton, SlowVoiceRow, useVoiceSetting } from '@/components/Voice';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  FriendlyError, agentChat, agentHint, agentLevel, agentScene, agentTranslate, agentWrap, hasApi, transcribe,
  type ChatLine, type CoachTurn, type Idea, type Level, type Wrap,
} from '@/lib/api';
import { clean, countWords, hesitationCount, offlineAnalysis } from '@/lib/analysis';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { speak, stopSpeaking, useSpeaker, useVoiceReady } from '@/lib/voice';
import { colors, fonts, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { dirIcon, tr } from '@/lib/i18n';
import type { Target, Variety } from '@/lib/target';
import type { Session } from '@/lib/types';
import { meetingOf, type MeetingKey } from '@/lib/meetings';
import { briefOf, initial, liveScenarios, type Scenario } from '@/lib/scenarios';

/** The coaches to talk with. Each has its own Shelled AI voice (see api/_lib/shelled.js). */
const COACHES = [
  { key: 'maya', name: 'Maya', about: 'Calm and clear', colors: ['#F4477A', '#EC2D5E'] },
  { key: 'leo', name: 'Leo', about: 'Easygoing and funny', colors: ['#3D8BFD', '#1E5FD8'] },
  { key: 'sara', name: 'Sara', about: 'Patient and kind', colors: ['#B36BF0', '#8A3FD1'] },
  { key: 'omar', name: 'Omar', about: 'Direct and focused', colors: ['#2EC07A', '#159A5B'] },
] as const;
type CoachKey = (typeof COACHES)[number]['key'];
/** Who is talking in the chat: a coach, or the person of a scenario the learner described (with a coach's voice). */
type Coach = { key: CoachKey; name: string; about: string; colors: readonly [string, string] };
/** What the brief of a rehearsal shows: a ready-made meeting, or the learner's own scenario. */
type Offer = { key: MeetingKey | 'custom'; title: string; with: string; you: string; custom?: Scenario };

/** A described scenario as the person the learner talks to. The voice is the app voice they picked for it. */
function persona(s: Scenario): Coach {
  const voice = COACHES.find((c) => c.key === s.voice) || COACHES[0];
  return { key: voice.key, name: (s.name || s.role || tr('The other person')).slice(0, 20), about: s.role, colors: ['#3A4070', '#171B35'] };
}

/** Languages a coach message can be translated into, each in its own name. */
const TRANSLATE: { key: Target; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'ar', label: 'العربية' },
  { key: 'fr', label: 'Français' },
  { key: 'es', label: 'Español' },
  { key: 'de', label: 'Deutsch' },
];
type TranslateTo = Target | 'off';

const FIRST_QUESTION: Record<Target, (coach: string) => string> = {
  en: (c) => `Hi, I'm ${c}! Let's see how you speak. Tell me a little about yourself: where are you from, and what do you do?`,
  ar: (c) => `أهلاً، أنا ${c}! لنتعرّف على مستواك. حدّثني قليلاً عن نفسك: من أين أنت، وماذا تعمل؟`,
  fr: (c) => `Salut, moi c'est ${c} ! Voyons comment tu parles. Parle-moi un peu de toi : tu viens d'où, et qu'est-ce que tu fais ?`,
  es: (c) => `¡Hola, soy ${c}! Vamos a ver cómo hablas. Cuéntame un poco sobre ti: ¿de dónde eres y a qué te dedicas?`,
  de: (c) => `Hallo, ich bin ${c}! Mal sehen, wie du sprichst. Erzähl mir ein bisschen von dir: Woher kommst du und was machst du?`,
};

const QUESTIONS = 3;
const MAX_SEC = 90;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };

type Msg =
  | { id: string; role: 'coach'; text: string }
  | { id: string; role: 'me'; text: string; turn?: CoachTurn };
type Mode = 'intro' | 'level' | 'result' | 'chat' | 'wrap';
type Busy = null | 'listening' | 'hearing' | 'thinking';

let seq = 0;
const newId = () => `m${Date.now().toString(36)}${seq++}`;


/** The request reference under an error, so a screenshot shows which call failed. */
const refOf = (e: unknown) => (e instanceof FriendlyError && e.ref ? `\n${tr('Ref')} ${e.ref}` : '');
export default function TalkScreen() {
  const { t, lang } = useT();
  const { profile, patchProfile, addSession } = useStore();
  const compactPicker = useWindowDimensions().height < 900;
  const router = useRouter();
  const { target, variety, setPractice } = usePracticeLanguage();
  const voice = useVoiceSetting();
  const voiceReady = useVoiceReady(target);

  const coachKey: CoachKey = (COACHES.some((c) => c.key === profile?.coach) ? profile?.coach : 'maya') as CoachKey;
  const host: Coach = COACHES.find((c) => c.key === coachKey)!;
  const savedLevel = profile?.levels?.[target];
  // Translating into the language being practiced would show the same words twice.
  const translateTo: TranslateTo = profile?.translateTo && profile.translateTo !== target ? profile.translateTo : 'off';
  const setTranslateTo = (to: TranslateTo) => patchProfile({ translateTo: to });

  // Opened from "Practice your meeting" with ?scene=...: the coach plays a part in that meeting. `scene`
  // is the one being talked right now (kept when the link changes), `offered` the one the link asks for.
  // "custom" with ?sid=...: a conversation the learner described; the AI plays the person described.
  const { scene: sceneParam, pick, sid } = useLocalSearchParams<{ scene?: string; pick?: string; sid?: string }>();
  const scenarios = profile?.scenarios;
  const offered: Offer | null = useMemo(() => {
    if (sceneParam !== 'custom') return meetingOf(sceneParam);
    const s = liveScenarios(scenarios).find((x) => x.id === sid);
    return s ? { key: 'custom', title: s.title || s.topic, with: s.role, you: s.goal || s.topic, custom: s } : null;
  }, [sceneParam, sid, scenarios]);
  const [scene, setScene] = useState<MeetingKey | 'custom' | null>(null);
  // The scenario being talked right now, as it was when the conversation started.
  const [custom, setCustom] = useState<Scenario | null>(null);
  // How a rehearsal is done: a call (they speak, the other person answers out loud) or text (typing, no sound).
  // Null in a normal talk with the coach. In a call the microphone still opens only when its button is tapped.
  const [via, setViaState] = useState<'call' | 'text' | null>(null);
  const viaNow = useRef<'call' | 'text' | null>(null);
  const setVia = (v: 'call' | 'text' | null) => { viaNow.current = v; setViaState(v); };
  const playing = scene === 'custom' ? custom : null;
  const meeting: Offer | null = playing ? { key: 'custom', title: playing.title || playing.topic, with: playing.role, you: playing.goal || playing.topic, custom: playing } : scene === 'custom' ? null : meetingOf(scene);
  const coach: Coach = useMemo(() => (playing ? persona(playing) : host), [playing, host]);
  // Who would play the meeting on offer (before it starts).
  const offerCoach: Coach = useMemo(() => (offered?.custom ? persona(offered.custom) : host), [offered, host]);
  const [mode, setMode] = useState<Mode>('intro');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [turns, setTurns] = useState<{ q: string; a: string }[]>([]);
  const [question, setQuestion] = useState('');
  const [level, setLevel] = useState<Level>('B1');
  const [result, setResult] = useState<{ level: Level; summary: string; strengths: string[]; focus: string[]; opener: string } | null>(null);
  const [wrap, setWrap] = useState<Wrap | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  // What the mic heard, waiting for the learner to check it (null when there is nothing to check).
  const [check, setCheck] = useState<string | null>(null);
  const review = profile?.reviewSpeech !== false;
  const setReview = (on: boolean) => patchProfile({ reviewSpeech: on });
  const [draft, setDraft] = useState('');
  // A conversation left with Back, so it can be picked up again.
  const [paused, setPaused] = useState<{ mode: Mode; target: Target } | null>(null);
  // A meeting was just picked while a conversation was open here: that one is set aside (and can be
  // continued from the brief), and the brief of the new one shows.
  const [seenPick, setSeenPick] = useState(pick);
  if (pick !== seenPick) {
    setSeenPick(pick);
    if (offered && mode !== 'intro') {
      setPaused({ mode, target });
      setMode('intro');
    }
  }
  // The level of this conversation came from a level check (a guess is used to talk, never saved as theirs).
  const [measured, setMeasured] = useState(true);
  // Answer ideas for when the learner is stuck.
  const [ideas, setIdeas] = useState<{ loading: boolean; list: Idea[]; failed?: boolean } | null>(null);
  const hintSeq = useRef(0);
  // The finished conversation, saved in the learner's history.
  const [savedId, setSavedId] = useState<string | null>(null);
  const rating = useRatingPrompt(mode === 'wrap' ? savedId : null);
  const talkSecs = useRef(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const live = useRef(true);
  const modeNow = useRef<Mode>('intro');
  useEffect(() => { modeNow.current = mode; }, [mode]);
  useEffect(() => () => { live.current = false; stopSpeaking(); }, []);
  // Leaving the tab stops the coach mid-sentence instead of talking over the next screen.
  const focused = useRef(true);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; stopSpeaking(); };
  }, []));

  const base = { target, lang, variety, coach: coach.name, name: profile?.name || '', ...(playing ? { scene: 'custom', custom: briefOf(playing) } : scene && scene !== 'custom' ? { scene } : null), ...(via === 'text' ? { typed: true } : null) };

  function say(text: string, voiceKey: CoachKey = coach.key) {
    // A call is always out loud and a text rehearsal never is; otherwise the learner's own voice setting decides.
    const aloud = viaNow.current === 'call' ? true : viaNow.current === 'text' ? false : voice.on;
    if (aloud && voiceReady && focused.current) speak(`talk-${newId()}`, text, target, voiceKey);
  }

  function addCoach(text: string) {
    setMessages((m) => [...m, { id: newId(), role: 'coach', text }]);
    say(text);
  }

  function pickCoach(key: CoachKey) {
    tap();
    patchProfile({ coach: key });
  }

  async function begin(check: boolean) {
    if (!(await ensureAiConsent(profile, patchProfile))) return;
    tap();
    setScene(null);
    setCustom(null);
    setVia(null);
    setTyping(false);
    setMeasured(true);
    setError('');
    setWrap(null);
    setResult(null);
    setCheck(null);
    setPaused(null);
    setIdeas(null);
    setSavedId(null);
    talkSecs.current = 0;
    if (check || !savedLevel) {
      // A normal talk is always with the chosen coach, also right after a scenario with someone else.
      const q = FIRST_QUESTION[target](host.name);
      setTurns([]);
      setQuestion(q);
      setMessages([{ id: newId(), role: 'coach', text: q }]);
      setMode('level');
      say(q, host.key);
    } else {
      setLevel(savedLevel);
      setMessages([{ id: newId(), role: 'coach', text: OPENERS[target] }]);
      setMode('chat');
      say(OPENERS[target], host.key);
    }
  }

  /** Starts a rehearsed meeting: the coach opens it in its role. The level is the last one known, never a guess shown as a result. */
  async function beginMeeting(offer: Offer, how: 'call' | 'text') {
    if (busy) return;
    if (!(await ensureAiConsent(profile, patchProfile))) return;
    tap();
    setError('');
    setWrap(null);
    setResult(null);
    setCheck(null);
    setPaused(null);
    setIdeas(null);
    setSavedId(null);
    talkSecs.current = 0;
    const lv: Level = savedLevel || (profile?.santa?.level?.cefr as Level | null | undefined) || 'B1';
    setLevel(lv);
    setMeasured(!!savedLevel);
    setBusy('thinking');
    try {
      // A ready-made meeting is played by the coach; the learner's own scenario by the person they described.
      const who = offer.custom ? persona(offer.custom) : host;
      const opener = await agentScene({ target, lang, variety, coach: who.name, name: profile?.name || '', scene: offer.key, ...(offer.custom ? { custom: briefOf(offer.custom) } : null) }, lv);
      if (!live.current) return;
      setCustom(offer.custom || null);
      setScene(offer.key);
      setVia(how);
      setTyping(how === 'text');
      setMessages([{ id: newId(), role: 'coach', text: opener }]);
      setMode('chat');
      say(opener, who.key);
    } catch (e) {
      setError((e instanceof FriendlyError ? e.message : t('The coach is busy. Please try again.')) + refOf(e));
    } finally {
      if (live.current) setBusy(null);
    }
  }

  /** Something the learner said (by voice or typed). */
  async function heard(text: string) {
    const said = text.trim();
    if (!said) return;
    setError('');
    hintSeq.current++;
    setIdeas(null);
    const mine: Msg = { id: newId(), role: 'me', text: said };
    setMessages((m) => [...m, mine]);
    setBusy('thinking');
    try {
      if (mode === 'level') {
        const next = [...turns, { q: question, a: said }];
        setTurns(next);
        const r = await agentLevel(base, next);
        if (!live.current) return;
        // The level check coaches too: show what to fix under their answer.
        if (r.correction || r.pronunciation) {
          const turn: CoachTurn = { reply: '', correction: r.correction ?? null, pronunciation: r.pronunciation ?? null, phrase: null };
          setMessages((m) => m.map((x) => (x.id === mine.id ? { ...mine, turn } : x)));
        }
        if (r.done) {
          setResult(r);
          setLevel(r.level);
          patchProfile((p) => ({ levels: { ...(p.levels || {}), [target]: r.level } }));
          // They went back while the coach was thinking: keep the result for when they return.
          if (modeNow.current === 'intro') setPaused({ mode: 'result', target });
          else setMode('result');
          tap('success');
        } else {
          setQuestion(r.question);
          addCoach(r.question);
        }
      } else {
        const history: ChatLine[] = [...messages, mine].map((m) => ({ role: m.role, text: m.text }));
        const got = await agentChat(base, level, history);
        if (!live.current) return;
        // Typed words were never heard: nothing about how they were said is shown or saved.
        const turn = viaNow.current === 'text' ? { ...got, pronunciation: null } : got;
        setMessages((m) => m.map((x) => (x.id === mine.id ? { ...mine, turn } : x)));
        addCoach(turn.reply);
      }
    } catch (e) {
      setError(`${e instanceof FriendlyError ? e.message : t('The coach is busy. Please try again.')} ${t('Your words are kept below. Tap Send to try again.')}${refOf(e)}`);
      // Take the unanswered line back out, and keep the words so they can send them again with one tap.
      setMessages((m) => m.filter((x) => x.id !== mine.id));
      if (mode === 'level') setTurns(turns);
      setCheck(said);
    } finally {
      if (live.current) setBusy(null);
    }
  }

  function startChat() {
    if (!result) return;
    tap();
    setMessages([{ id: newId(), role: 'coach', text: result.opener }]);
    setMode('chat');
    say(result.opener);
  }

  async function finish() {
    const said = messages.filter((m) => m.role === 'me').length;
    stopSpeaking();
    if (!said) return setMode('intro');
    setBusy('thinking');
    setError('');
    setIdeas(null);
    try {
      const w = await agentWrap(base, level, messages.map((m) => ({ role: m.role, text: m.text })));
      if (!live.current) return;
      setWrap(w);
      // The conversation counts like any practice: words, streak, and the mistakes to review.
      const session = talkSession(messages, w, measured ? level : null, target, variety, talkSecs.current);
      addSession(session);
      setSavedId(session.id);
      if (modeNow.current === 'intro') setPaused({ mode: 'wrap', target });
      else setMode('wrap');
      tap('success');
    } catch (e) {
      setError((e instanceof FriendlyError ? e.message : t('The coach is busy. Please try again.')) + refOf(e));
    } finally {
      if (live.current) setBusy(null);
    }
  }

  /** The mic heard something: let them check it first, or send it straight on. */
  function spoke(text: string, seconds = 0) {
    talkSecs.current += seconds;
    // On a call the words go straight on, like in a real one. (The check step stays for a normal talk.)
    if (!review || viaNow.current === 'call') return heard(text);
    setBusy(null);
    setCheck(text);
  }

  function sendChecked(always = false) {
    const text = (check || '').trim();
    if (!text || busy) return;
    tap();
    if (always) setReview(false);
    setCheck(null);
    heard(text);
  }

  async function askIdeas() {
    if (busy === 'thinking' || ideas?.loading) return;
    tap();
    const seq = ++hintSeq.current;
    setIdeas({ loading: true, list: [] });
    try {
      const list = await agentHint(base, mode === 'level' ? savedLevel || 'A2' : level, messages.map((m) => ({ role: m.role, text: m.text })));
      if (live.current && seq === hintSeq.current) setIdeas({ loading: false, list });
    } catch {
      if (live.current && seq === hintSeq.current) setIdeas({ loading: false, list: [], failed: true });
    }
  }

  function goBack() {
    stopSpeaking();
    hintSeq.current++;
    setIdeas(null);
    // Back while the mic is on: the mic bar goes away and drops that take, so nothing is "listening" now.
    setBusy((b) => (b === 'listening' ? null : b));
    setPaused(mode === 'level' || mode === 'chat' || mode === 'result' ? { mode, target } : null);
    setMode('intro');
  }

  function resume() {
    if (!paused) return;
    tap();
    setMode(paused.mode);
    setPaused(null);
  }

  function sendTyped() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    heard(text);
  }

  const inTalk = mode === 'level' || mode === 'chat';

  /* ---------------- A meeting to rehearse (from Practice your meeting) ---------------- */
  if (mode === 'intro' && offered) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => { tap(); router.navigate('/learn'); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.iconBtn}>
            <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.ink} />
          </Pressable>
          <LinearGradient colors={['#0E1020', '#23284A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.meet}>
            <View style={styles.meetTag}><View style={styles.meetDot} /><T w="semibold" size={11} color={colors.white}>{t(offered.custom ? 'YOUR SCENARIO' : 'MEETING REHEARSAL')}</T></View>
            {/* A scenario's words are the learner's own: shown as written, never translated. */}
            <T w="extrabold" size={24} color={colors.white} style={{ marginTop: 12, lineHeight: 31 }} content={!!offered.custom}>{offered.custom ? offered.title : t(offered.title)}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}>
              <Avatar coach={offerCoach} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={15} color={colors.white} content={!!offered.custom}>{offerCoach.name}</T>
                <T size={12} color="rgba(255,255,255,0.75)" content={!!offered.custom}>{offered.custom ? (offered.with ? `${offered.with} · ${t('AI')}` : t('AI')) : `${t(offered.with)} · ${t('AI')}`}</T>
              </View>
            </View>
            {offered.custom?.traits ? <T size={13} color="rgba(255,255,255,0.8)" style={{ marginTop: 12, lineHeight: 20 }} numberOfLines={4} content>{offered.custom.traits}</T> : null}
            <View style={styles.meetYou}>
              <T w="semibold" size={11} color="rgba(255,255,255,0.7)">{t(offered.custom && !offered.custom.goal ? 'ABOUT' : 'YOUR PART')}</T>
              <T w="medium" size={15} color={colors.white} style={{ marginTop: 2, lineHeight: 22 }} content={!!offered.custom}>{offered.custom ? offered.you : t(offered.you)}</T>
            </View>
          </LinearGradient>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 12 }}>
            {t('{name} is an AI playing this part. You talk out loud, it answers like the other person would, and it corrects you as you go. At the end you get a summary.', { name: offerCoach.name })}
          </T>
          {error ? <T size={13} color={colors.brandDark} style={{ marginTop: 10 }}>{error}</T> : null}
          {!hasApi ? (
            <Card style={{ marginTop: 20 }}><T size={14}>{t('The AI coach is not connected in this build.')}</T></Card>
          ) : (
            <>
              <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 18 }}>{t('How do you want to rehearse?')}</T>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <Button label={t('Call')} icon="call" variant="dark" loading={busy === 'thinking'} onPress={() => beginMeeting(offered, 'call')} style={{ flex: 1 }} />
                <Button label={t('Text')} icon="chatbubble-ellipses" variant="secondary" disabled={busy === 'thinking'} onPress={() => beginMeeting(offered, 'text')} style={{ flex: 1 }} />
              </View>
              <T size={12} color={colors.inkSoft} style={{ marginTop: 6 }}>{t('Call: you talk and {name} answers out loud. What you say is sent as it was heard. Text: you write to each other.', { name: offerCoach.name })}</T>
            </>
          )}
          {offered.custom ? (
            <Button label={t('Change this scenario')} icon="create-outline" variant="secondary" onPress={() => router.push({ pathname: '/scenario', params: { id: offered.custom!.id } })} style={{ marginTop: 10 }} />
          ) : null}
          {paused && paused.target === target ? (
            <Button label={t(paused.mode === 'wrap' ? 'See the summary' : 'Continue the conversation')} icon="chatbubbles" variant="secondary" onPress={resume} style={{ marginTop: 10 }} />
          ) : null}
          <Pressable onPress={() => { tap(); router.push('/meeting'); }} accessibilityRole="button" style={{ alignSelf: 'center', paddingVertical: 14 }}>
            <T w="semibold" size={14} color={colors.brand}>{t('Choose another meeting')}</T>
          </Pressable>
        </ScrollView>
      </Screen>
    );
  }

  /* ---------------- Start screen ---------------- */
  if (mode === 'intro') {
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T w="bold" size={26}>{t('Live coach')}</T>
            <View style={styles.beta}><T w="semibold" size={11} color={colors.brand}>{t('FREE BETA')}</T></View>
          </View>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 4 }}>
            {t('Have a real conversation out loud. Your coach checks your level, talks with you, and fixes grammar and pronunciation as you go.')}
          </T>

          {hasApi && paused && paused.target === target ? (
            <View style={styles.resume}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar coach={coach} size={36} />
                <T w="semibold" size={14} style={{ flex: 1 }}>{t(paused.mode === 'wrap' ? 'Your conversation summary is ready.' : 'Your conversation with {name} is still here.', { name: coach.name })}</T>
              </View>
              <Button label={t(paused.mode === 'wrap' ? 'See the summary' : 'Continue the conversation')} icon="chatbubbles" onPress={resume} style={{ marginTop: 12 }} />
            </View>
          ) : null}

          <T w="semibold" size={14} color={colors.inkSoft} style={styles.label}>{t('Pick your coach')}</T>
          <View style={styles.coaches}>
            {COACHES.map((c) => {
              const on = c.key === coachKey;
              return (
                <Pressable
                  key={c.key}
                  onPress={() => pickCoach(c.key)}
                  style={[styles.coachCard, on && { borderColor: c.colors[1], backgroundColor: colors.card }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${c.name}, ${t(c.about)}`}
                >
                  <Avatar coach={c} size={52} />
                  <T w="semibold" size={15} style={{ marginTop: 8 }}>{c.name}</T>
                  <T size={11} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t(c.about)}</T>
                  {on ? <View style={[styles.tick, { backgroundColor: c.colors[1] }]}><Ionicons name="checkmark" size={13} color={colors.white} /></View> : null}
                </Pressable>
              );
            })}
          </View>

          <T w="semibold" size={14} color={colors.inkSoft} style={styles.label}>{t('Language to practice')}</T>
          <TargetPicker compact={compactPicker} target={target} variety={variety} onChange={(tg, v) => setPractice(tg, v)} />

          {!hasApi ? (
            <Card style={{ marginTop: 20 }}><T size={14}>{t('The AI coach is not connected in this build.')}</T></Card>
          ) : savedLevel ? (
            <>
              <Card style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <LevelBadge level={savedLevel} />
                <T size={14} style={{ flex: 1 }}>{t('Your last level check: {level}. Your coach will talk at this level.', { level: savedLevel })}</T>
              </Card>
              <Button label={t(paused && paused.target === target ? 'Start a new conversation' : 'Start talking')} icon="chatbubbles" variant={paused && paused.target === target ? 'secondary' : 'primary'} onPress={() => begin(false)} style={{ marginTop: 16 }} />
              <Button label={t('Check my level again')} icon="podium" variant="secondary" onPress={() => begin(true)} style={{ marginTop: 10 }} />
            </>
          ) : (
            <>
              <Button label={t('Check my level and start')} icon="podium" onPress={() => begin(true)} style={{ marginTop: 22 }} />
              <T size={12} color={colors.inkFaint} style={{ textAlign: 'center', marginTop: 8 }}>{t('Three short questions, about one minute.')}</T>
            </>
          )}

          {/* How the talk works: there when wanted, below the start button so it never pushes it off screen. */}
          <Collapse title={t('Options')} icon="options-outline" style={{ marginTop: 20 }}>
            <View style={[styles.setting, { marginTop: 0 }]}>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={15}>{t('Check what I said before sending')}</T>
                <T size={13} color={colors.inkSoft}>{t(review ? 'You can fix any word the app heard wrong, then send it.' : 'What you say goes to your coach right away.')}</T>
              </View>
              {/* Switches draw themselves left to right; mirroring them breaks the web version. */}
              <View style={{ direction: 'ltr' }}>
                <Switch value={review} onValueChange={(v) => { tap(); setReview(v); }} trackColor={{ true: colors.good, false: colors.line }} thumbColor={colors.white} accessibilityLabel={t('Check what I said before sending')} />
              </View>
            </View>

            {voiceReady ? <View style={{ marginTop: 10 }}><SlowVoiceRow /></View> : null}
          </Collapse>
        </ScrollView>
      </Screen>
    );
  }

  /* ---------------- Conversation ---------------- */
  return (
    <Screen>
      <View style={styles.topBar}>
        <Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.iconBtn}>
          <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.ink} />
        </Pressable>
        <Avatar coach={coach} size={36} />
        <View style={{ flex: 1 }}>
          <T w="semibold" size={15}>{meeting ? `${coach.name} · ${t('AI')}` : coach.name}</T>
          <T size={12} color={colors.inkSoft}>
            {mode === 'level' ? t('Level check: question {n} of {total}', { n: Math.min(turns.length + 1, QUESTIONS), total: QUESTIONS })
              : mode === 'chat' && meeting ? `${t(via === 'call' ? 'On a call' : via === 'text' ? 'Text rehearsal' : 'Meeting rehearsal')} · ${meeting.custom ? meeting.title : t(meeting.title)}`
              : mode === 'chat' ? t('Talking at level {level}', { level })
              : mode === 'result' ? t('Level check done') : t('Conversation summary')}
          </T>
        </View>
        {mode === 'chat' && messages.some((m) => m.role === 'me') ? (
          <Pressable onPress={finish} disabled={!!busy} style={styles.endBtn} accessibilityRole="button">
            <T w="semibold" size={13} color={colors.brand}>{t('Finish')}</T>
          </Pressable>
        ) : null}
      </View>

      <TranslateBar target={target} value={translateTo} onChange={setTranslateTo} />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={scroller}
          contentContainerStyle={styles.chat}
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((m) => (m.role === 'coach'
            ? <CoachBubble key={m.id} id={m.id} text={m.text} target={target} coach={coach} autoTo={translateTo} />
            : <MyBubble key={m.id} msg={m} target={target} />))}

          {busy === 'thinking' ? (
            <View style={[styles.bubble, styles.coachBubble, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
              <ActivityIndicator size="small" color={colors.inkSoft} />
              <T size={14} color={colors.inkSoft}>{t('{name} is thinking...', { name: coach.name })}</T>
            </View>
          ) : null}

          {ideas && inTalk ? (
            <View style={styles.ideas}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="bulb" size={18} color={colors.gold} />
                <T w="semibold" size={14} style={{ flex: 1 }}>{t('Ideas for your answer')}</T>
                <Pressable onPress={() => { tap(); hintSeq.current++; setIdeas(null); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Close')}>
                  <Ionicons name="close" size={20} color={colors.inkSoft} />
                </Pressable>
              </View>
              {ideas.loading ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
                  <ActivityIndicator size="small" color={colors.inkSoft} />
                  <T size={13} color={colors.inkSoft}>{t('Finding ideas...')}</T>
                </View>
              ) : ideas.failed ? (
                <Pressable onPress={askIdeas} accessibilityRole="button" style={{ marginTop: 10 }}>
                  <T size={13} color={colors.brand}>{t('Could not get ideas. Tap to try again.')}</T>
                </Pressable>
              ) : (
                <>
                  {ideas.list.map((x, i) => (
                    <View key={i} style={styles.idea}>
                      <View style={{ flex: 1 }}>
                        <T w="medium" size={15} content>{x.text}</T>
                        {x.meaning ? <T size={13} color={colors.inkSoft} content>{x.meaning}</T> : null}
                      </View>
                      {voiceReady ? <ListenButton id={`idea-${i}-${x.text}`} text={x.text} target={target} compact /> : null}
                    </View>
                  ))}
                  <T size={12} color={colors.inkSoft} style={{ marginTop: 8 }}>{t('Say one of these out loud, change it, or answer your own way.')}</T>
                </>
              )}
            </View>
          ) : null}

          {mode === 'result' && result ? (
            <Card style={{ marginTop: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <LevelBadge level={result.level} big />
                <View style={{ flex: 1 }}>
                  <T w="bold" size={17}>{t('Your level: {level}', { level: result.level })}</T>
                  <T size={12} color={colors.inkSoft}>{t(LEVEL_NAMES[result.level])}</T>
                </View>
              </View>
              {result.summary ? <T size={14} style={{ marginTop: 12 }} content>{result.summary}</T> : null}
              <Points title={t('What you do well')} items={result.strengths} color={colors.good} icon="checkmark-circle" />
              <Points title={t('What to work on')} items={result.focus} color={colors.filler} icon="arrow-up-circle" />
              <Button label={t('Start the conversation')} icon="chatbubbles" onPress={startChat} style={{ marginTop: 16 }} />
            </Card>
          ) : null}

          {mode === 'wrap' && wrap ? (
            <Card style={{ marginTop: 8 }}>
              <T w="bold" size={17}>{t(meeting ? 'Your rehearsal report' : 'Nice talking with you!')}</T>
              {wrap.handled ? <T w="medium" size={15} style={{ marginTop: 8 }} content>{wrap.handled}</T> : null}
              {wrap.summary ? <T size={14} style={{ marginTop: 8 }} content>{wrap.summary}</T> : null}
              {meeting ? <Mistakes messages={messages} /> : null}
              <Points title={t('How to come across as more confident')} items={wrap.confidence || []} color={colors.accent} icon="shield-checkmark" />
              <Points title={t('What went well')} items={wrap.wins} color={colors.good} icon="checkmark-circle" />
              <Points title={t('Practice next')} items={wrap.next} color={colors.filler} icon="arrow-up-circle" />
              {wrap.practice.length ? (
                <>
                  <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 14 }}>{t('Useful phrases')}</T>
                  {wrap.practice.map((p, i) => (
                    <View key={i} style={styles.phraseRow}>
                      <T size={14} style={{ flex: 1 }} content>{p}</T>
                      {voiceReady ? <ListenButton id={`wrap-${i}-${p}`} text={p} target={target} compact /> : null}
                    </View>
                  ))}
                </>
              ) : null}
              {savedId ? (
                <>
                  <View style={styles.saved}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.good} />
                    <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('Saved to your sessions. Your words and fixes now count in your progress.')}</T>
                  </View>
                  <Button label={t('See the full report')} icon="stats-chart" onPress={() => router.push(`/session/${savedId}`)} style={{ marginTop: 12 }} />
                  {messages.some((m) => m.role === 'me' && m.turn?.correction) ? (
                    <Button label={t('Practice your fixes')} icon="repeat" variant="secondary" onPress={() => router.push({ pathname: '/drill', params: { session: savedId } })} style={{ marginTop: 10 }} />
                  ) : null}
                </>
              ) : null}
              <Button label={t('New conversation')} icon="refresh" variant={savedId ? 'secondary' : 'primary'} onPress={() => { setMode('intro'); setMessages([]); setPaused(null); }} style={{ marginTop: 10 }} />
            </Card>
          ) : null}

          {error ? (
            <View style={styles.error}>
              <Ionicons name="information-circle" size={18} color={colors.grammar} />
              <T size={13} style={{ flex: 1 }}>{error}</T>
            </View>
          ) : null}
        </ScrollView>

        {inTalk ? (
          check !== null ? (
            <View style={styles.review}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="ear" size={18} color={colors.brand} />
                <T w="semibold" size={15} style={{ flex: 1 }}>{t('Is this what you said?')}</T>
                <Pressable onPress={() => { tap(); setCheck(null); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Discard')}>
                  <Ionicons name="close" size={22} color={colors.inkSoft} />
                </Pressable>
              </View>
              <T size={12} color={colors.inkSoft}>{t('Tap the text to fix a word we heard wrong, or send it as it is.')}</T>
              <TextInput
                value={check}
                onChangeText={setCheck}
                multiline
                style={[styles.reviewInput, inputText(check, '', true)]}
                accessibilityLabel={t('What we heard')}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => { tap(); setCheck(null); }} style={({ pressed }) => [styles.againBtn, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button">
                  <Ionicons name="mic" size={18} color={colors.brand} />
                  <T w="semibold" size={14} color={colors.brand}>{t('Record again')}</T>
                </Pressable>
                <Pressable onPress={() => sendChecked()} disabled={!check.trim() || !!busy} style={({ pressed }) => [styles.sendWide, { opacity: !check.trim() || busy ? 0.45 : pressed ? 0.85 : 1 }]} accessibilityRole="button">
                  <Ionicons name="send" size={16} color={colors.white} />
                  <T w="semibold" size={14} color={colors.white}>{t('Send')}</T>
                </Pressable>
              </View>
              <Pressable onPress={() => sendChecked(true)} disabled={!check.trim() || !!busy} hitSlop={6} style={{ alignSelf: 'center' }} accessibilityRole="button">
                <T size={12} color={colors.inkSoft} style={{ textDecorationLine: 'underline' }}>{t('Send, and always send right away from now on')}</T>
              </Pressable>
            </View>
          ) : typing ? (
            <View style={styles.typeBar}>
              <Pressable onPress={() => setTyping(false)} hitSlop={8} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('Speak instead')}>
                <Ionicons name="mic" size={22} color={colors.brand} />
              </Pressable>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={t('Type your answer')}
                placeholderTextColor={colors.inkFaint}
                onSubmitEditing={sendTyped}
                returnKeyType="send"
                style={[styles.typeInput, inputText(draft, '', true)]}
              />
              <Pressable onPress={sendTyped} disabled={!draft.trim() || !!busy} style={[styles.sendBtn, (!draft.trim() || !!busy) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
                <Ionicons name="send" size={18} color={colors.white} />
              </Pressable>
            </View>
          ) : (
            <MicBar
              target={target}
              disabled={busy === 'thinking' || busy === 'hearing'}
              onBusy={setBusy}
              onText={spoke}
              onError={setError}
              onType={() => setTyping(true)}
              onIdeas={askIdeas}
            />
          )
        ) : null}
      </KeyboardAvoidingView>
      <RatingPrompt visible={rating.visible} onClose={rating.close} />
    </Screen>
  );
}

const OPENERS: Record<Target, string> = {
  en: "Hi again! What's new with you? Tell me about your day.",
  ar: 'أهلاً من جديد! ما الجديد عندك؟ حدّثني عن يومك.',
  fr: "Re-bonjour ! Quoi de neuf ? Raconte-moi ta journée.",
  es: '¡Hola de nuevo! ¿Qué hay de nuevo? Cuéntame cómo va tu día.',
  de: 'Hallo nochmal! Was gibt es Neues? Erzähl mir von deinem Tag.',
};

const LEVEL_NAMES: Record<Level, string> = {
  A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate', C1: 'Advanced', C2: 'Near native',
};

/** A finished live conversation as a practice session, so it shows in history and progress. */
function talkSession(msgs: Msg[], w: Wrap, level: Level | null, target: Target, variety: Variety | undefined, seconds: number): Session {
  const mine = msgs.filter((m): m is Extract<Msg, { role: 'me' }> => m.role === 'me');
  const transcript = clean(mine.map((m) => m.text).join(' '));
  // On-device counts (fillers, and fair scores if the coach sent none).
  const local = offlineAnalysis(transcript, 'casual', 'talk', target);
  const grammar = mine.flatMap((m) => {
    const c = m.turn?.correction;
    return c ? [{ quote: c.said, issue: c.issue || tr('Grammar'), fix: c.better, explanation: c.why, time: null }] : [];
  });
  const pronunciation = mine.flatMap((m) => {
    const p = m.turn?.pronunciation;
    return p ? [{ word: p.word, tip: p.tip, time: null }] : [];
  });
  const vocabulary = mine.flatMap((m) => {
    const p = m.turn?.phrase;
    return p ? [{ quote: m.text.length > 90 ? `${m.text.slice(0, 88)}...` : m.text, better: p.better, explanation: p.why, time: null }] : [];
  });
  const scores = w.scores || local.scores;
  const weighted = scores.grammar * 0.3 + scores.fluency * 0.3 + scores.vocabulary * 0.2 + scores.clarity * 0.2;
  const overall = Math.round((w.overall != null ? w.overall : weighted) * 10) / 10;
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    context: 'casual',
    source: 'talk',
    durationSec: seconds ? Math.round(seconds) : null,
    transcript,
    segments: [],
    wordCount: Math.max(0, countWords(transcript) - hesitationCount(transcript, target)),
    analysis: {
      ...local,
      overall,
      level: level ?? local.level,
      scores,
      summary: w.summary || local.summary,
      grammar,
      vocabulary,
      pronunciation,
      strengths: w.wins.length ? w.wins : local.strengths,
      nextStep: w.next.join(' ') || local.nextStep,
      improved: '',
      engine: 'ai',
    },
    ...(target !== 'en' ? { target, variety: target === 'ar' ? variety || 'msa' : undefined } : null),
  };
}

/* ---------------- Pieces ---------------- */

function Avatar({ coach, size }: { coach: Coach; size: number }) {
  return (
    <LinearGradient colors={coach.colors as unknown as [string, string]} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <T w="bold" size={size * 0.42} color={colors.white}>{initial(coach.name)}</T>
    </LinearGradient>
  );
}

function LevelBadge({ level, big }: { level: Level; big?: boolean }) {
  const s = big ? 56 : 44;
  return (
    <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
      <T w="bold" size={big ? 20 : 16} color={colors.brand}>{level}</T>
    </View>
  );
}

/** The report after a rehearsal: what they said and how to say it, taken from the corrections made during the talk. */
function Mistakes({ messages }: { messages: Msg[] }) {
  const { t } = useT();
  const fixes = messages.flatMap((m) => (m.role === 'me' && m.turn?.correction ? [m.turn.correction] : [])).slice(0, 6);
  return (
    <View style={{ marginTop: 14 }}>
      <T w="semibold" size={13} color={colors.inkSoft}>{t('Your mistakes')}</T>
      {fixes.length ? fixes.map((c, i) => (
        <View key={i} style={{ marginTop: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.grammarSoft }}>
          <T size={13} color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }} content>{c.said}</T>
          <T w="semibold" size={14} style={{ marginTop: 2 }} content>{c.better}</T>
          {c.why ? <T size={12} color={colors.inkSoft} style={{ marginTop: 2 }} content>{c.why}</T> : null}
        </View>
      )) : <T size={14} style={{ marginTop: 6 }}>{t('No mistakes were corrected in this rehearsal.')}</T>}
    </View>
  );
}

function Points({ title, items, color, icon }: { title: string; items: string[]; color: string; icon: keyof typeof Ionicons.glyphMap }) {
  if (!items.length) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <T w="semibold" size={13} color={colors.inkSoft}>{title}</T>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'flex-start' }}>
          <Ionicons name={icon} size={17} color={color} style={{ marginTop: 2 }} />
          <T size={14} style={{ flex: 1 }} content>{x}</T>
        </View>
      ))}
    </View>
  );
}

/** Under the chat header: translate every coach message into a chosen language, or not. */
function TranslateBar({ target, value, onChange }: { target: Target; value: TranslateTo; onChange: (to: TranslateTo) => void }) {
  const { t } = useT();
  const options: { key: TranslateTo; label: string }[] = [{ key: 'off', label: t('Off') }, ...TRANSLATE.filter((o) => o.key !== target)];
  return (
    <View style={styles.translateBar}>
      <View style={styles.translateLabel}>
        <Ionicons name="language" size={16} color={colors.inkSoft} />
        <T w="semibold" size={12} color={colors.inkSoft}>{t('Translate')}</T>
      </View>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable key={o.key} onPress={() => { tap(); onChange(o.key); }} style={[styles.langPill, on && styles.langPillOn]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={o.key === 'off' ? t('Translation off') : o.label}>
              <T w="semibold" size={12} color={on ? colors.white : colors.inkSoft} style={{ lineHeight: 18 }}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function CoachBubble({ id, text, target, coach, autoTo }: { id: string; text: string; target: Target; coach: Coach; autoTo: TranslateTo }) {
  const { t } = useT();
  const { playingKey } = useSpeaker();
  const ready = useVoiceReady(target);
  const key = `again-${id}`;
  const slowKey = `slow-${id}`;
  // A language picked on this message wins over the one chosen for the whole chat.
  const [pick, setPick] = useState<TranslateTo | null>(null);
  const [menu, setMenu] = useState(false);
  const to = pick ?? autoTo;
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 10, maxWidth: '88%' }}>
      <Avatar coach={coach} size={28} />
      <View style={[styles.bubble, styles.coachBubble, { flexShrink: 1 }]}>
        <T size={15} content>{text}</T>
        {to !== 'off' ? <Translation text={text} to={to} /> : null}
        <View style={styles.bubbleTools}>
          {ready ? (
            <Pressable onPress={() => { tap(); speak(key, text, target, coach.key); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(playingKey === key ? 'Stop' : 'Listen')}>
              <Ionicons name={playingKey === key ? 'stop-circle' : 'volume-medium'} size={20} color={colors.inkSoft} />
            </Pressable>
          ) : null}
          {ready ? (
            <Pressable onPress={() => { tap(); speak(slowKey, text, target, coach.key, true); }} hitSlop={8} style={styles.toolBtn} accessibilityRole="button" accessibilityLabel={t(playingKey === slowKey ? 'Stop' : 'Listen slowly')}>
              <Ionicons name={playingKey === slowKey ? 'stop-circle' : 'speedometer-outline'} size={17} color={playingKey === slowKey ? colors.brand : colors.inkSoft} />
              <T w="semibold" size={12} color={playingKey === slowKey ? colors.brand : colors.inkSoft}>{t('Slow')}</T>
            </Pressable>
          ) : null}
          <Pressable onPress={() => { tap(); setMenu((v) => !v); }} hitSlop={8} style={styles.toolBtn} accessibilityRole="button" accessibilityLabel={t('Translate this message')}>
            <Ionicons name="language" size={18} color={menu ? colors.brand : colors.inkSoft} />
            <T w="semibold" size={12} color={menu ? colors.brand : colors.inkSoft}>{t('Translate')}</T>
          </Pressable>
        </View>
        {menu ? (
          <View style={styles.pickRow}>
            {TRANSLATE.filter((o) => o.key !== target).map((o) => {
              const on = to === o.key;
              return (
                <Pressable key={o.key} onPress={() => { tap(); setPick(on ? 'off' : o.key); setMenu(false); }} style={[styles.langPill, on && styles.langPillOn]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={o.label}>
                  <T w="semibold" size={12} color={on ? colors.white : colors.inkSoft} style={{ lineHeight: 18 }}>{o.label}</T>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The translation of one coach message, under a thin line. */
function Translation({ text, to }: { text: string; to: Target }) {
  const { t } = useT();
  const [state, setState] = useState<{ to: Target; text: string; failed?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    agentTranslate(text, to)
      .then((out) => { if (live) setState({ to, text: out }); })
      .catch(() => { if (live) setState({ to, text: '', failed: true }); });
    return () => { live = false; };
  }, [text, to, attempt]);
  const current = state?.to === to ? state : null;
  return (
    <View style={styles.translation}>
      {!current ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ActivityIndicator size="small" color={colors.inkFaint} />
          <T size={13} color={colors.inkFaint}>{t('Translating...')}</T>
        </View>
      ) : current.failed ? (
        <Pressable onPress={() => { setState(null); setAttempt((n) => n + 1); }} accessibilityRole="button">
          <T size={13} color={colors.brand}>{t('Could not translate. Tap to try again.')}</T>
        </Pressable>
      ) : (
        <T size={14} color={colors.inkSoft} content>{current.text}</T>
      )}
    </View>
  );
}

function MyBubble({ msg, target }: { msg: Extract<Msg, { role: 'me' }>; target: Target }) {
  const { t } = useT();
  const ready = useVoiceReady(target);
  const turn = msg.turn;
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '88%', marginTop: 10 }}>
      <View style={[styles.bubble, styles.myBubble]}>
        <T size={15} color={colors.white} content>{msg.text}</T>
      </View>
      {turn?.correction ? (
        <Fix color={colors.grammar} bg={colors.grammarSoft} icon="create" title={t('Better')} text={turn.correction.better} why={turn.correction.why} said={turn.correction.said} listen={ready ? `fix-${msg.id}` : ''} target={target} />
      ) : null}
      {turn?.phrase ? (
        <Fix color={colors.vocab} bg={colors.vocabSoft} icon="sparkles" title={t('More natural')} text={turn.phrase.better} why={turn.phrase.why} listen={ready ? `phrase-${msg.id}` : ''} target={target} />
      ) : null}
      {turn?.pronunciation ? (
        <Fix color={colors.pron} bg={colors.pronSoft} icon="mic-circle" title={t('Say it clearly')} text={turn.pronunciation.word} why={turn.pronunciation.tip} listen={ready ? `pron-${msg.id}` : ''} target={target} />
      ) : null}
    </View>
  );
}

function Fix({ color, bg, icon, title, text, why, said, listen, target }: { color: string; bg: string; icon: keyof typeof Ionicons.glyphMap; title: string; text: string; why?: string; said?: string; listen: string; target: Target }) {
  return (
    <View style={[styles.fix, { backgroundColor: bg, borderColor: color }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={icon} size={15} color={color} />
        <T w="semibold" size={12} color={color}>{title}</T>
      </View>
      {said ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textDecorationLine: 'line-through' }} content>{said}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
        <T w="semibold" size={14} style={{ flex: 1 }} content>{text}</T>
        {listen ? <ListenButton id={listen} text={text} target={target} compact /> : null}
      </View>
      {why ? <T size={12} color={colors.inkSoft} style={{ marginTop: 2 }} content>{why}</T> : null}
    </View>
  );
}

/** Big mic button: tap to talk, tap again to send. */
function MicBar({ target, disabled, onBusy, onText, onError, onType, onIdeas }: {
  target: Target; disabled: boolean; onBusy: (b: Busy) => void; onText: (s: string, seconds: number) => void; onError: (s: string) => void; onType: () => void; onIdeas: () => void;
}) {
  const { t } = useT();
  // Start and stop are shared with every other recording screen (src/lib/useMic.ts): the button answers
  // the tap in the same frame, and a recorder that throws on stop can never leave it stuck.
  const mic = useMic(PRESET);
  const { meter, recording, starting, stopping } = mic;
  const [hearing, setHearing] = useState(false);
  // Only the halo follows the loudness; the mic bar redraws once a second while recording.
  // The meter also keeps the loudest moment, to notice a mic that hears nothing.
  const rs = meter.status;
  const seconds = rs.seconds;
  const cannotHear = recording && rs.metering && seconds >= 4 && !rs.heard;

  useEffect(() => {
    if (recording && seconds >= MAX_SEC) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  // Phones stop the mic when the app leaves the screen, so end the take cleanly instead of hanging.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && mic.live()) {
        stop(true);
        onError(tr('Recording stopped because you left the app. Tap the mic to try again.'));
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Switching to another tab ends the take too, so the mic never keeps listening out of sight.
  useFocusEffect(useCallback(() => () => {
    mic.cancel();
    if (mic.live()) stop(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  async function start() {
    if (disabled) return;
    onError('');
    const r = await mic.start();
    if (r === 'recording') {
      onBusy('listening');
      tap('medium');
    } else if (r === 'denied') {
      onError(t('Lango needs the microphone to hear you. You can also type instead.'));
    } else if (r === 'failed') {
      onError(t('Could not start the microphone. You can type instead.'));
      onBusy(null);
    }
  }

  async function stop(cancel = false) {
    const done = await mic.stop();
    if (!done) return;
    const { uri, duration } = done;
    if (cancel || !uri) return onBusy(null);
    if (duration < 1) {
      onBusy(null);
      return onError(t('That was very short. Hold on a moment longer next time.'));
    }
    setHearing(true);
    onBusy('hearing');
    try {
      const res = await transcribe(uri, target, true);
      if (countWords(res.text) < 1) {
        onBusy(null);
        return onError(t('We could not hear enough speech. Try again a little closer to the mic.'));
      }
      onText(res.text, duration);
    } catch (e) {
      onBusy(null);
      onError((e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.')) + refOf(e));
    } finally {
      setHearing(false);
    }
  }

  return (
    <View style={styles.micBar}>
      <Pressable onPress={onType} hitSlop={8} style={styles.sideBtn} accessibilityRole="button" accessibilityLabel={t('Type instead')} disabled={recording}>
        <Ionicons name="keypad" size={22} color={recording ? colors.line : colors.inkSoft} />
        <T size={11} color={recording ? colors.line : colors.inkSoft} style={styles.sideLabel} numberOfLines={2}>{t('Type')}</T>
      </Pressable>
      <View style={{ alignItems: 'center', flex: 1 }}>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[styles.micHalo, { transform: [{ scale: recording ? grow(meter.level, 0.35) : 1 }], opacity: recording ? 1 : 0 }]} />
          <Pressable
            onPress={() => (recording ? stop() : start())}
            disabled={((disabled || hearing) && !recording) || starting || stopping}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: (disabled || hearing) && !recording && !starting ? 0.45 : 1 })}
            accessibilityRole="button"
            accessibilityLabel={t(recording ? 'Stop recording' : 'Start recording')}
          >
            <LinearGradient colors={recording || stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
              {hearing || starting || stopping ? <ActivityIndicator color={colors.white} /> : <Ionicons name={recording ? 'stop' : 'mic'} size={30} color={colors.white} />}
            </LinearGradient>
          </Pressable>
        </View>
        <T size={12} color={cannotHear ? colors.grammar : colors.inkSoft} style={{ marginTop: 6, textAlign: 'center' }}>
          {stopping ? t('Saving…') : starting ? t('Starting…') : cannotHear ? t('We cannot hear you yet. Check your microphone, or move a little closer.') : recording ? `${fmtTime(seconds)}  ${t('Tap to send')}` : hearing ? t('Listening back...') : t('Tap to talk')}
        </T>
      </View>
      {recording ? (
        <Pressable onPress={() => stop(true)} hitSlop={8} style={styles.sideBtn} accessibilityRole="button" accessibilityLabel={t('Cancel')}>
          <Ionicons name="close" size={22} color={colors.inkSoft} />
          <T size={11} color={colors.inkSoft} style={styles.sideLabel} numberOfLines={2}>{t('Cancel')}</T>
        </Pressable>
      ) : (
        <Pressable onPress={onIdeas} disabled={disabled || hearing} hitSlop={8} style={[styles.sideBtn, (disabled || hearing) && { opacity: 0.45 }]} accessibilityRole="button" accessibilityLabel={t('Help me answer')}>
          <Ionicons name="bulb-outline" size={22} color={colors.gold} />
          <T size={11} color={colors.inkSoft} style={styles.sideLabel} numberOfLines={2}>{t('Help me')}</T>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 40 },
  meet: { borderRadius: radius.xl, padding: 20, marginTop: 8 },
  meetTag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  meetDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34C36B' },
  meetYou: { marginTop: 16, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.md, padding: 14 },
  label: { marginTop: 22, marginBottom: 10 },
  beta: { backgroundColor: colors.brandSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  coaches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  coachCard: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%', alignItems: 'center', padding: 14, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.cardMuted },
  tick: { position: 'absolute', top: 8, end: 8, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  endBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: colors.brandSoft },
  chat: { padding: 16, paddingBottom: 24 },
  translateBar: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  translateLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30 },
  langPill: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  langPillOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  bubbleTools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 6, marginTop: 6 },
  toolBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  translation: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  coachBubble: { backgroundColor: colors.card, borderBottomLeftRadius: 6, alignSelf: 'flex-start', ...shadow },
  myBubble: { backgroundColor: colors.brand, borderBottomRightRadius: 6, alignSelf: 'flex-end' },
  fix: { marginTop: 6, borderRadius: radius.md, borderWidth: 1, borderStartWidth: 3, padding: 10 },
  phraseRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.bg },
  error: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 12, backgroundColor: colors.grammarSoft, borderRadius: radius.md, padding: 12 },
  micBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card },
  micHalo: { position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft },
  mic: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  sideBtn: { width: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 },
  sideLabel: { textAlign: 'center', lineHeight: 14 },
  resume: { marginTop: 20, padding: 14, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.brandSoft },
  ideas: { marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.line },
  idea: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.card },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, padding: 14, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  review: { gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card },
  reviewInput: { minHeight: 64, maxHeight: 150, borderWidth: 1.5, borderColor: colors.brandSoft, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: fonts.regular, color: colors.ink, backgroundColor: colors.bg, textAlignVertical: 'top' },
  againBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 46, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  sendWide: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: radius.md, backgroundColor: colors.brand },
  typeBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card },
  typeInput: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, fontFamily: fonts.regular, color: colors.ink, backgroundColor: colors.bg },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
