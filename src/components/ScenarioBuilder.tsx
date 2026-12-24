// Create your own scenario. A call or a chat with Lango (the learner chooses): in a call Lango asks out loud
// and the learner answers with the mic, which opens only on a tap; in a chat they type. Either way: the learner writes who they will talk to and what about,
// adds what the person is like, and Lango turns it into the scene an AI will play. Nothing is sent until
// Send is tapped, and what was written goes to the AI only after the learner agreed to that.
// The other person is always an AI with one of the app's own voices, and the screen says so.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, T, fmtTime, inputText, tap } from './ui';
import { RecordingPresets } from 'expo-audio';
import { FriendlyError, agentBrief, hasApi, transcribe } from '@/lib/api';
import type { LookHint } from '@/lib/look';
import { countWords } from '@/lib/analysis';
import { useMic } from '@/lib/useMic';
import { grow } from '@/lib/recorderMeter';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { speak, stopSpeaking, useSpeaker, useVoiceReady } from '@/lib/voice';
import { FILE_BYTES, FILE_CHARS, MAX_MESSAGE, MAX_MESSAGES, isStartWord, isTextFile, VOICES, briefOf, briefReady, MAX_SAVED, canAddScenario, liveScenarios, newScenarioId, saveScenario, voiceFor, type Brief, type Scenario, type VoiceKey } from '@/lib/scenarios';
import { colors, fonts, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import type { Target } from '@/lib/target';

type Line = { id: number; from: 'lango' | 'me'; text: string; sub?: string; file?: boolean };
type Picked = { name: string; text: string };

/**
 * Lets the learner choose a text file on the web and reads its first part on the device. Resolves with null when
 * they close the chooser, and with 'unreadable' for a file that is not plain text or is too large.
 */
function pickTextFile(): Promise<Picked | 'unreadable' | null> {
  return new Promise((settle) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.md,.csv,.tsv,.json,.log,.srt,.vtt,text/*';
    // Some phones only answer a chooser that is part of the page.
    input.style.display = 'none';
    document.body.appendChild(input);
    const resolve = (v: Picked | 'unreadable' | null) => { input.remove(); settle(v); };
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      if (!isTextFile(f.name, f.type) || f.size > FILE_BYTES) return resolve('unreadable');
      try {
        const text = (await f.slice(0, FILE_CHARS * 4).text()).replace(/\u0000/g, '').trim().slice(0, FILE_CHARS);
        resolve(text ? { name: f.name.slice(0, 60), text } : 'unreadable');
      } catch { resolve('unreadable'); }
    };
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
/** Choosing a file needs the browser's own chooser. Phone builds have no file chooser yet. */
const CAN_ATTACH = Platform.OS === 'web';

/** What a voice says when its play button is tapped, in the language being practised. */
const SAMPLE: Record<Target, string> = {
  en: 'Hello, thanks for making time. Shall we start?',
  ar: 'مرحباً، شكراً على وقتك. هل نبدأ؟',
  fr: 'Bonjour, merci pour votre temps. On commence ?',
  es: 'Hola, gracias por tu tiempo. ¿Empezamos?',
  de: 'Hallo, danke für Ihre Zeit. Fangen wir an?',
};

const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };
/** The longest one spoken answer can be. */
const MAX_SEC = 45;
/** Lango's own voice in a call: one of the app's AI voices. */
const LANGO_VOICE = 'maya';

// The cartoon's code (the drawing and src/lib/look.ts) is fetched when a screen first shows a face, as one file of
// its own. It is not imported directly: a module shared by two lazily loaded screens would be moved into the code
// every visitor downloads at start.
type Face = typeof import('@/components/CallCharacter');
let faceCode: Face | null = null;
function useFace(): Face | null {
  const [face, setFace] = useState(faceCode);
  useEffect(() => {
    if (face) return;
    let on = true;
    import('@/components/CallCharacter').then((m) => { faceCode = m; if (on) setFace(m); }, () => {});
    return () => { on = false; };
  }, [face]);
  return face;
}

export default function ScenarioBuilder() {
  const { t, lang } = useT();
  const router = useRouter();
  const { profile, patchProfile } = useStore();
  const { target } = usePracticeLanguage();
  const voiceReady = useVoiceReady(target);
  const { playingKey } = useSpeaker();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // Opened from a saved scenario: it is changed, not copied.
  const [editing] = useState<Scenario | null>(() => liveScenarios(profile?.scenarios).find((s) => s.id === id) || null);
  const [brief, setBrief] = useState<Brief | null>(() => (editing ? briefOf(editing) : null));
  const [voice, setVoice] = useState<VoiceKey | null>(editing?.voice ?? null);
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  // What is known about how the person looks, for the cartoon on a call. Lango asks about it once, never twice.
  const [look, setLook] = useState<LookHint | undefined>(editing?.look);
  const lookAsked = useRef(!!editing);
  const [lines, setLines] = useState<Line[]>(() => [editing
    ? { id: 0, from: 'lango', text: t('Here is your scenario. Tell me what to change or add, or start.') }
    : { id: 0, from: 'lango', text: t('Tell me about the conversation you want to rehearse. Who is it with, and what is it about?'), sub: t('For example: "A meeting with John about selling my car. John bargains hard and is always in a hurry."') }]);
  // How the learner describes it: in a call (Lango asks out loud, they answer with the mic) or in a chat (typing).
  // Nothing is chosen for them: until they pick, nothing is spoken and no microphone opens.
  const [way, setWay] = useState<'call' | 'chat' | null>(null);
  const wayNow = useRef(way);
  const langoSays = (text: string) => { if (wayNow.current === 'call') speak(`lango-${seq.current}`, text, lang as Target, LANGO_VOICE); };
  function choose(next: 'call' | 'chat') {
    tap();
    wayNow.current = next;
    setWay(next);
    setError('');
    if (next === 'call') langoSays(lines[lines.length - 1].text);
    else stopSpeaking();
  }
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(1);
  const live = useRef(true);
  const scroller = useRef<ScrollViewInstance>(null);
  useEffect(() => () => { live.current = false; stopSpeaking(); }, []);

  const sent = lines.filter((l) => l.from === 'me').length;
  const ready = briefReady(brief);
  // The box closes only once there is enough to start; before that the learner can always go on.
  const full = ready && sent >= MAX_MESSAGES;
  // A new scenario needs room in the list. Nothing saved is ever removed to make it.
  const room = !!editing || canAddScenario(profile?.scenarios);
  const sending = useRef(false);
  const who = brief?.name || brief?.role || t('The other person');
  const chosen = voiceFor(gender, voice);
  const face = useFace();
  const chosenGender = VOICES.find((v) => v.key === chosen)?.gender || 'female';

  async function attach() {
    if (busy || full || sending.current) return;
    tap();
    setError('');
    const f = await pickTextFile();
    if (!live.current || !f) return;
    if (f === 'unreadable') return setError(t('Lango can read text files for now (.txt, .md, .csv), up to 1 MB. For a PDF or Word file, paste the important part here.'));
    send(undefined, f);
  }

  async function send(spoken?: string, file?: Picked) {
    // A message too long is never cut in silence: it stays in the box (a spoken one is put there) to be shortened.
    if (!file && (spoken ?? draft).trim().length > MAX_MESSAGE) {
      if (spoken !== undefined) {
        wayNow.current = 'chat';
        setWay('chat');
        setDraft(spoken.trim());
      }
      setError(t('That was a lot for one message. Shorten it here, then send.'));
      return;
    }
    const text = file ? '' : (spoken ?? draft).trim().slice(0, MAX_MESSAGE);
    // "Start", said or written once the scene is set, starts the rehearsal. It is not sent anywhere.
    if (!file && ready && !busy && isStartWord(text)) {
      if (spoken === undefined) setDraft('');
      if (room) start();
      else setError(t('You have {n} saved scenarios, which is the most. Delete one in Practice your meeting to start this one.', { n: MAX_SAVED }));
      return;
    }
    if ((!text && !file) || busy || full || sending.current) return;
    sending.current = true;
    // What they wrote goes to the AI: only after they agreed to that.
    if (!(await ensureAiConsent(profile, patchProfile).catch(() => false))) { sending.current = false; return; }
    tap();
    setError('');
    // A file shows as its name. Its text is sent once to set the scene and is not kept; only the facts in the scene stay.
    const mine: Line = file ? { id: seq.current++, from: 'me', text: file.name, file: true } : { id: seq.current++, from: 'me', text };
    setLines((l) => [...l, mine]);
    if (spoken === undefined && !file) setDraft('');
    setBusy(true);
    try {
      const r = await agentBrief(lang, text, brief, file, look, CAN_ATTACH);
      if (!live.current) return;
      // A question to Lango ("can I add a file?") is answered and changes nothing in the scene.
      if (r.brief) setBrief(r.brief);
      if (r.gender) setGender(r.gender);
      // Checked by the server, and again where it is drawn (`fullLook`).
      setLook((was) => r.look ?? was);
      // Once the scene is set, one question about how the person looks, so their cartoon can be drawn.
      // Not on a turn where Lango answers a question of theirs: the answer comes first.
      const aboutLook = r.ready && r.askLook && !r.answered && !lookAsked.current ? r.askLook : '';
      if (aboutLook) lookAsked.current = true;
      const next = aboutLook || r.ask || t(r.ready ? 'The scene is set. Add anything else about them, or start.' : 'Who is the other person, and what is the conversation about?');
      const reply = r.ready && (r.ask || aboutLook) && !r.answered ? `${t('The scene is set.')} ${next}` : next;
      setLines((l) => [...l, { id: seq.current++, from: 'lango', text: reply }]);
      langoSays(reply);
      if (r.ready) tap('success');
    } catch (e) {
      if (!live.current) return;
      // The message comes back to the box, so nothing they wrote is lost.
      // (In a call it goes to the box too, and the box opens.)
      setLines((l) => l.filter((x) => x.id !== mine.id));
      if (!file) setDraft((d) => (spoken !== undefined && d.trim() ? `${d.trim()} ${text}` : text));
      if (wayNow.current === 'call' && !file) { wayNow.current = 'chat'; setWay('chat'); }
      setError((e instanceof FriendlyError ? e.message : t('The coach is busy. Please try again.')) + (e instanceof FriendlyError && e.ref ? `\n${t('Ref')} ${e.ref}` : ''));
    } finally {
      sending.current = false;
      if (live.current) setBusy(false);
    }
  }

  function start() {
    if (!ready || !brief || !room) return;
    stopSpeaking();
    const now = Date.now();
    const s: Scenario = { ...brief, id: editing?.id || newScenarioId(now), at: now, voice: chosen, ...(look ? { look } : null) };
    patchProfile((p) => ({ scenarios: saveScenario(p.scenarios, s) }));
    router.dismissTo({ pathname: '/talk', params: { scene: 'custom', sid: s.id, pick: String(now) } });
  }

  const last = lines[lines.length - 1];
  const tail = brief && !busy && !error && last.from === 'lango' ? last : null;
  const shown = tail ? lines.slice(0, -1) : lines;

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable onPress={() => { tap(); if (router.canGoBack()) router.back(); else router.replace('/meeting'); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.iconBtn}>
          <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={18} accessibilityRole="header">{t('Create your own scenario')}</T>
          <T size={12} color={colors.inkSoft}>{t('Describe it, and an AI plays the other person.')}</T>
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scroller} contentContainerStyle={styles.chat} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}>
          {shown.map((l) => (l.from === 'lango' ? (
            <LangoLine key={l.id} line={l} />
          ) : (
            <View key={l.id} style={[styles.bubble, styles.myBubble, l.file && { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              {l.file ? <Ionicons name="document-text" size={18} color={colors.white} /> : null}
              <T size={15} color={colors.white} style={{ flexShrink: 1 }} content>{l.text}</T>
            </View>
          )))}
          {busy ? (
            <View style={styles.langoRow}>
              <View style={styles.langoFace}><Ionicons name="sparkles" size={14} color={colors.white} /></View>
              <View style={[styles.bubble, styles.langoBubble, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                <ActivityIndicator size="small" color={colors.inkSoft} />
                <T size={14} color={colors.inkSoft}>{t('Setting the scene...')}</T>
              </View>
            </View>
          ) : null}
          {error ? (
            <View style={styles.error}>
              <Ionicons name="information-circle" size={18} color={colors.grammar} />
              <T size={13} style={{ flex: 1 }}>{error}</T>
            </View>
          ) : null}

          {brief ? (
            <LinearGradient colors={['#0E1020', '#23284A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.scene}>
              <View style={styles.tag}><View style={styles.dot} /><T w="semibold" size={11} color={colors.white}>{t('YOUR SCENARIO')}</T></View>
              {brief.title ? <T w="extrabold" size={21} color={colors.white} style={{ marginTop: 10, lineHeight: 28 }} content>{brief.title}</T> : null}
              <Fact icon="person" label={t('With')} value={[brief.name, brief.role].filter(Boolean).join(' · ')} />
              <Fact icon="chatbubble-ellipses" label={t('About')} value={brief.topic} />
              <Fact icon="happy" label={t('What they are like')} value={brief.traits} />
              <Fact icon="flag" label={t('What they want')} value={brief.wants} />
              <Fact icon="trophy" label={t('Your goal')} value={brief.goal} />
              <Fact icon="document-text" label={t('What they know')} value={brief.notes} />
              {ready ? (
                <View style={styles.face}>
                  <View style={styles.faceTile}>
                    {face ? <View style={{ marginTop: 8 }}><face.CallCharacter look={face.fullLook(look, who, chosenGender)} gender={chosenGender} size={76} reduced /></View> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="semibold" size={13} color={colors.white} content>{t('{name} on a call', { name: who })}</T>
                    <T size={12} color="rgba(255,255,255,0.75)" style={{ marginTop: 2, lineHeight: 17 }}>{t('A cartoon drawn from your description. Tell me how they look (age, hair, beard, glasses, clothes) and I will redraw them.')}</T>
                  </View>
                </View>
              ) : null}
            </LinearGradient>
          ) : null}

          {ready ? (
            <View style={styles.voices}>
              <T w="semibold" size={15}>{t('Pick a voice for {name}', { name: who })}</T>
              <T size={12} color={colors.inkSoft} style={{ marginTop: 2 }}>{t("These are the app's AI voices. Nobody's real voice is copied.")}</T>
              <View style={styles.voiceGrid}>
                {VOICES.map((v) => {
                  const on = v.key === chosen;
                  const key = `voice-${v.key}`;
                  return (
                    <Pressable key={v.key} onPress={() => { tap(); setVoice(v.key); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${v.name}, ${t(v.gender === 'female' ? "A woman's voice" : "A man's voice")}`} style={[styles.voice, on && styles.voiceOn]}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <T w="semibold" size={14}>{v.name}</T>
                        <T size={11} color={colors.inkSoft}>{t(v.gender === 'female' ? "A woman's voice" : "A man's voice")}</T>
                      </View>
                      {voiceReady ? (
                        <Pressable onPress={() => { tap(); setVoice(v.key); speak(key, SAMPLE[target], target, v.key); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(playingKey === key ? 'Stop' : 'Listen')} style={styles.play}>
                          <Ionicons name={playingKey === key ? 'stop' : 'play'} size={15} color={colors.brand} />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              {!hasApi ? <T size={13} color={colors.inkSoft} style={{ marginTop: 12 }}>{t('The AI coach is not connected in this build.')}</T> : !room ? (
                <T w="medium" size={13} color={colors.brandDark} style={{ marginTop: 12 }}>{t('You have {n} saved scenarios, which is the most. Delete one in Practice your meeting to start this one.', { n: MAX_SAVED })}</T>
              ) : (
                <Button label={t('Start the rehearsal')} icon="videocam" variant="dark" disabled={busy} onPress={start} style={{ marginTop: 14 }} />
              )}
              <T size={12} color={colors.inkSoft} style={{ marginTop: 8, textAlign: 'center' }}>{t('{name} is played by an AI. It is a rehearsal, not the real person.', { name: who })}</T>
            </View>
          ) : null}
          {/* Lango's newest line sits under the scene, next to the box, so its question is never scrolled away. */}
          {tail ? <LangoLine line={tail} /> : null}
        </ScrollView>

        {way === null ? (
          <View style={styles.ways}>
            <T w="semibold" size={13} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('How do you want to describe it?')}</T>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <WayButton icon="call" title={t('Call Lango')} sub={t('Say it out loud. Lango asks with an AI voice.')} onPress={() => choose('call')} main />
              <WayButton icon="chatbubble-ellipses" title={t('Chat with Lango')} sub={t('Type it, like a message.')} onPress={() => choose('chat')} />
            </View>
          </View>
        ) : way === 'call' ? (
          <CallBar lang={lang as Target} disabled={busy || full} done={full} onText={(text) => send(text)} onError={setError} onType={() => choose('chat')} onFile={CAN_ATTACH ? attach : undefined} ensure={() => ensureAiConsent(profile, patchProfile)} />
        ) : (
        <View style={styles.bar}>
          <Pressable onPress={() => choose('call')} disabled={busy} style={styles.swap} accessibilityRole="button" accessibilityLabel={t('Speak instead')}>
            <Ionicons name="call" size={20} color={colors.brand} />
          </Pressable>
          {CAN_ATTACH ? (
            <Pressable onPress={attach} disabled={busy || full} style={[styles.swap, { backgroundColor: colors.cardMuted }, (busy || full) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={t('Add a file')}>
              <Ionicons name="attach" size={22} color={colors.inkSoft} />
            </Pressable>
          ) : null}
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={!full}
            multiline
                        placeholder={t(full ? 'That is enough to start.' : brief ? 'Add more details' : 'Describe the conversation')}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, inputText(draft, '', true)]}
            accessibilityLabel={t('Describe the conversation')}
          />
          <Pressable onPress={() => send()} disabled={!draft.trim() || busy || full} style={[styles.send, (!draft.trim() || busy || full) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
            <Ionicons name="send" size={18} color={colors.white} />
          </Pressable>
        </View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function WayButton({ icon, title, sub, onPress, main }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void; main?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={({ pressed }) => [styles.way, main && styles.wayMain, { opacity: pressed ? 0.88 : 1 }]}>
      <Ionicons name={icon} size={22} color={main ? colors.white : colors.brand} />
      <T w="bold" size={15} color={main ? colors.white : colors.ink} style={{ marginTop: 6, textAlign: 'center' }}>{title}</T>
      <T size={12} color={main ? 'rgba(255,255,255,0.9)' : colors.inkSoft} style={{ marginTop: 2, textAlign: 'center' }}>{sub}</T>
    </Pressable>
  );
}

/**
 * The call: one big mic. It opens only when tapped and closes when tapped again, after 45 seconds, or when
 * the app is left (each ends the take the same way). What was said is written down and sent as the learner's message.
 */
function CallBar({ lang, disabled, done, onText, onError, onType, onFile, ensure }: { lang: Target; disabled: boolean; done: boolean; onText: (text: string) => void; onError: (s: string) => void; onType: () => void; /** Adds a text file about the person or the meeting. Missing where no file can be chosen. */ onFile?: () => void; ensure: () => Promise<boolean> }) {
  const { t } = useT();
  const mic = useMic(PRESET);
  const { meter, recording, starting, stopping } = mic;
  const [hearing, setHearing] = useState(false);
  const seconds = meter.status.seconds;
  const live = useRef(true);
  useEffect(() => () => { live.current = false; mic.cancel(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (recording && seconds >= MAX_SEC) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);
  // Phones stop the mic when the app leaves the screen. The take ends as if the stop button was tapped,
  // so what was already said is not lost. `stopRef` is this render's stop, so it sends with the current brief.
  const stopRef = useRef(stop);
  useEffect(() => { stopRef.current = stop; });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active' && mic.live()) stopRef.current(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Another screen on top of this one ends the take too: the mic never listens out of sight.
  useFocusEffect(useCallback(() => () => {
    mic.cancel();
    if (mic.live()) stopRef.current(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  async function start() {
    if (disabled) return;
    onError('');
    // Their voice goes to the AI to be written down: only after they agreed to that.
    const r = await mic.start(ensure);
    if (r === 'recording') tap('medium');
    else if (r === 'denied') onError(t('Lango needs the microphone to hear you. You can also type instead.'));
    else if (r === 'failed') onError(t('Could not start the microphone. You can type instead.'));
  }

  async function stop(cancel = false) {
    const take = await mic.stop();
    if (!take || cancel || !live.current) return;
    if (!take.uri) return onError(t('Something went wrong. Please try again.'));
    if (take.duration < 1) return onError(t('That was very short. Hold on a moment longer next time.'));
    setHearing(true);
    try {
      const res = await transcribe(take.uri, lang, true);
      if (!live.current) return;
      if (countWords(res.text) < 1) return onError(t('We could not hear enough speech. Try again a little closer to the mic.'));
      onText(res.text);
    } catch (e) {
      if (live.current) onError(e instanceof FriendlyError ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      if (live.current) setHearing(false);
    }
  }

  const waiting = disabled || hearing;
  return (
    <View style={styles.callBar}>
      <Pressable onPress={onType} disabled={recording || stopping || hearing} style={styles.side} accessibilityRole="button" accessibilityLabel={t('Type instead')}>
        <Ionicons name="keypad" size={22} color={recording || stopping || hearing ? colors.line : colors.inkSoft} />
        <T size={11} color={recording || stopping || hearing ? colors.line : colors.inkSoft} style={{ textAlign: 'center', lineHeight: 14 }} numberOfLines={2}>{t('Type')}</T>
      </Pressable>
      <View style={{ alignItems: 'center', flex: 1 }}>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[styles.halo, { transform: [{ scale: recording ? grow(meter.level, 0.35) : 1 }], opacity: recording ? 1 : 0 }]} />
          <Pressable
            onPress={() => (recording ? stop() : start())}
            disabled={(waiting && !recording) || starting || stopping}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: waiting && !recording && !starting ? 0.45 : 1 })}
            accessibilityRole="button"
            accessibilityLabel={t(recording ? 'Stop recording' : 'Start recording')}
          >
            <LinearGradient colors={recording || stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
              {hearing || starting || stopping ? <ActivityIndicator color={colors.white} /> : <Ionicons name={recording ? 'stop' : 'mic'} size={30} color={colors.white} />}
            </LinearGradient>
          </Pressable>
        </View>
        <T size={12} color={colors.inkSoft} style={{ marginTop: 6, textAlign: 'center' }}>
          {stopping ? t('Saving…') : starting ? t('Starting…') : recording ? `${fmtTime(seconds)}  ${t('Tap to send')}` : hearing ? t('Listening back...') : done ? t('That is enough to start.') : t('Tap to talk')}
        </T>
      </View>
      {recording ? (
        <Pressable onPress={() => stop(true)} style={styles.side} accessibilityRole="button" accessibilityLabel={t('Cancel')}>
          <Ionicons name="close" size={22} color={colors.inkSoft} />
          <T size={11} color={colors.inkSoft} style={{ textAlign: 'center', lineHeight: 14 }} numberOfLines={2}>{t('Cancel')}</T>
        </Pressable>
      ) : onFile ? (
        <Pressable onPress={onFile} disabled={waiting || starting || stopping || done} style={[styles.side, (waiting || starting || stopping || done) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={t('Add a file')}>
          <Ionicons name="attach" size={24} color={colors.inkSoft} />
          <T size={11} color={colors.inkSoft} style={{ textAlign: 'center', lineHeight: 14 }} numberOfLines={2}>{t('File')}</T>
        </Pressable>
      ) : <View style={styles.side} />}
    </View>
  );
}

function LangoLine({ line }: { line: Line }) {
  return (
    <View style={styles.langoRow}>
      <View style={styles.langoFace}><Ionicons name="sparkles" size={14} color={colors.white} /></View>
      <View style={[styles.bubble, styles.langoBubble]}>
        <T size={15} content>{line.text}</T>
        {line.sub ? <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }} content>{line.sub}</T> : null}
      </View>
    </View>
  );
}

function Fact({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  if (!value) return null;
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={15} color="rgba(255,255,255,0.7)" style={{ marginTop: 3 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={11} color="rgba(255,255,255,0.65)">{label}</T>
        <T w="medium" size={14} color={colors.white} style={{ lineHeight: 21 }} content>{value}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)' },
  faceTile: { width: 72, height: 72, borderRadius: 20, overflow: 'hidden', alignItems: 'center', backgroundColor: '#C9D4F2' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chat: { padding: 16, paddingBottom: 24, width: '100%', maxWidth: 720, alignSelf: 'center' },
  langoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 10, maxWidth: '90%' },
  langoFace: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  langoBubble: { backgroundColor: colors.card, flexShrink: 1, ...shadow },
  myBubble: { backgroundColor: colors.brand, alignSelf: 'flex-end', maxWidth: '88%', marginTop: 10 },
  error: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.grammarSoft, borderRadius: radius.md, padding: 12, marginTop: 12 },
  scene: { borderRadius: radius.xl, padding: 18, marginTop: 16 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.brand },
  fact: { flexDirection: 'row', gap: 10, marginTop: 12 },
  voices: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  voiceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  voice: { flexDirection: 'row', alignItems: 'center', gap: 6, flexGrow: 1, flexBasis: '46%', minHeight: 52, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 8 },
  voiceOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  bar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card, width: '100%', maxWidth: 720, alignSelf: 'center' },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, backgroundColor: colors.cardMuted, paddingHorizontal: 16, paddingVertical: 11, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  ways: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card, width: '100%', maxWidth: 720, alignSelf: 'center' },
  way: { flex: 1, minWidth: 0, minHeight: 104, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 12 },
  wayMain: { backgroundColor: colors.brand, borderColor: colors.brand },
  swap: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  callBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card, width: '100%', maxWidth: 720, alignSelf: 'center' },
  halo: { position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft },
  mic: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  side: { width: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
