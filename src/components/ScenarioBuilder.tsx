// Create your own scenario. A chat with Lango: the learner writes who they will talk to and what about,
// adds what the person is like, and Lango turns it into the scene an AI will play. Nothing is sent until
// Send is tapped, and what was written goes to the AI only after the learner agreed to that.
// The other person is always an AI with one of the app's own voices, and the screen says so.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, T, inputText, tap } from './ui';
import { FriendlyError, agentBrief, hasApi } from '@/lib/api';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { speak, stopSpeaking, useSpeaker, useVoiceReady } from '@/lib/voice';
import { MAX_MESSAGE, MAX_MESSAGES, VOICES, briefOf, briefReady, MAX_SAVED, canAddScenario, liveScenarios, newScenarioId, saveScenario, voiceFor, type Brief, type Scenario, type VoiceKey } from '@/lib/scenarios';
import { colors, fonts, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import type { Target } from '@/lib/target';

type Line = { id: number; from: 'lango' | 'me'; text: string; sub?: string };

/** What a voice says when its play button is tapped, in the language being practised. */
const SAMPLE: Record<Target, string> = {
  en: 'Hello, thanks for making time. Shall we start?',
  ar: 'مرحباً، شكراً على وقتك. هل نبدأ؟',
  fr: 'Bonjour, merci pour votre temps. On commence ?',
  es: 'Hola, gracias por tu tiempo. ¿Empezamos?',
  de: 'Hallo, danke für Ihre Zeit. Fangen wir an?',
};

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
  const [lines, setLines] = useState<Line[]>(() => [editing
    ? { id: 0, from: 'lango', text: t('Here is your scenario. Tell me what to change or add, or start.') }
    : { id: 0, from: 'lango', text: t('Tell me about the conversation you want to rehearse. Who is it with, and what is it about?'), sub: t('For example: "A meeting with John about selling my car. John bargains hard and is always in a hurry."') }]);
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

  async function send() {
    const text = draft.trim().slice(0, MAX_MESSAGE);
    if (!text || busy || full || sending.current) return;
    sending.current = true;
    // What they wrote goes to the AI: only after they agreed to that.
    if (!(await ensureAiConsent(profile, patchProfile).catch(() => false))) { sending.current = false; return; }
    tap();
    setError('');
    const mine: Line = { id: seq.current++, from: 'me', text };
    setLines((l) => [...l, mine]);
    setDraft('');
    setBusy(true);
    try {
      const r = await agentBrief(lang, text, brief);
      if (!live.current) return;
      setBrief(r.brief);
      if (r.gender) setGender(r.gender);
      const next = r.ask || t(r.ready ? 'The scene is set. Add anything else about them, or start.' : 'Who is the other person, and what is the conversation about?');
      setLines((l) => [...l, { id: seq.current++, from: 'lango', text: r.ready && r.ask ? `${t('The scene is set.')} ${next}` : next }]);
      if (r.ready) tap('success');
    } catch (e) {
      if (!live.current) return;
      // The message comes back to the box, so nothing they wrote is lost.
      setLines((l) => l.filter((x) => x.id !== mine.id));
      setDraft(text);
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
    const s: Scenario = { ...brief, id: editing?.id || newScenarioId(now), at: now, voice: chosen };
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
            <View key={l.id} style={[styles.bubble, styles.myBubble]}><T size={15} color={colors.white} content>{l.text}</T></View>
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

        <View style={styles.bar}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={!full}
            multiline
            maxLength={MAX_MESSAGE}
            placeholder={t(full ? 'That is enough to start.' : brief ? 'Add more about them or the meeting' : 'Describe the conversation')}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, inputText(draft, '', true)]}
            accessibilityLabel={t('Describe the conversation')}
          />
          <Pressable onPress={send} disabled={!draft.trim() || busy || full} style={[styles.send, (!draft.trim() || busy || full) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
            <Ionicons name="send" size={18} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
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
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
