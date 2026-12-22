// A set-up page for the owner, not part of the learner's app (nothing links to it): /santa-check
// It is loaded only when that address is opened (src/app/santa-check.tsx), so learners never download it.
// 1. Puts the purchased Santa model into the app's store. The file is licensed for use in the app, not for
//    publishing, so it is not in the repository; the server accepts only that exact file (by fingerprint).
// 2. Plays Santa's voice from the live server and shows which provider, voice and model really made it.
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { T } from '@/components/ui';
import { API_BASE } from '@/lib/api';
import { colors, radius } from '@/lib/theme';

const PART = 600 * 1024;
const LINE = 'Ho! Ho! Hooo! Merry Christmas! I am Santa Lango, and I am so glad you are here.';

function toBase64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export default function SantaCheck() {
  const router = useRouter();
  const [model, setModel] = useState('Checking...');
  const [voice, setVoice] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const url = `${API_BASE}/api/health?asset=santa`;

  const check = async () => {
    try {
      // A few bytes, not the file itself.
      const r = await fetch(`${url}&status=1`);
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ready) setModel(`On the server: ${(j.bytes / 1048576).toFixed(2)} MB. Santa will use it. If he still looks like the old one, wait half a minute and open him again.`);
      else setModel(j.error === 'no_store' ? 'This site has no storage connected, so the model cannot be kept here.' : r.ok ? 'Not uploaded yet.' : `The server answered ${r.status}.`);
    } catch { setModel('Could not reach the server.'); }
  };
  useEffect(() => {
    // check() is async: it asks the server first and only then shows the answer.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const n = Math.ceil(bytes.length / PART);
      for (let i = 0; i < n; i++) {
        setModel(`Uploading part ${i + 1} of ${n}...`);
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ part: i, data: toBase64(bytes.subarray(i * PART, (i + 1) * PART)) }) });
        if (!r.ok) { const j = await r.json().catch(() => ({})); setModel(j.error === 'not_the_model' ? 'This is not the Santa file the app expects (santa-for-lango.glb).' : `Upload failed (${r.status} ${j.error || ''}).`); return; }
      }
      await check();
    } catch { setModel('Upload failed. Please try again.'); } finally { setBusy(false); }
  };

  // mood "welcome": the expressive model, for lines fetched ahead. mood "reply": the fast model, for his answers in the call.
  const testVoice = async (mood: 'welcome' | 'reply') => {
    setVoice('Asking the server for Santa\'s voice...');
    try {
      const t0 = Date.now();
      const r = await fetch(`${API_BASE}/api/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: LINE, language: 'en', coach: 'santa', mood }) });
      const j = await r.json();
      const took = ((Date.now() - t0) / 1000).toFixed(1);
      if (!r.ok || !j.audio) { setVoice(`The server could not make the voice (${r.status} ${j.error || ''}) after ${took} s. The app would use the device's own voice.`); return; }
      setVoice(j.voice === 'shelled' ? `Playing: ElevenLabs voice ${j.voiceId}, model ${j.model}. The server needed ${took} s to make this line.` : `Playing a BACKUP voice (${j.voice}), not Santa's ElevenLabs voice, after ${took} s. The Santa voice service did not answer.`);
      new Audio(`data:${j.mimeType || 'audio/mpeg'};base64,${j.audio}`).play().catch(() => {});
    } catch { setVoice('Could not reach the server.'); }
  };

  if (Platform.OS !== 'web') return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T>This page is for the web preview.</T></View>;
  const card = { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 10 } as const;
  const btn = { backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 12, alignSelf: 'flex-start', opacity: busy ? 0.5 : 1 } as const;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <T w="bold" size={24}>Santa set-up</T>
      <View style={card}>
        <T w="semibold" size={16}>1. The purchased Santa model</T>
        <T size={14} color={colors.inkSoft}>{model}</T>
        <input ref={input} type="file" accept=".glb" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
        <Pressable disabled={busy} onPress={() => input.current?.click()} style={btn} accessibilityRole="button"><T w="semibold" color={colors.white}>Choose santa-for-lango.glb</T></Pressable>
      </View>
      <View style={card}>
        <T w="semibold" size={16}>2. Santa&apos;s real voice on this site</T>
        <T size={14} color={colors.inkSoft}>{voice || 'Tap to hear the voice this site really makes, see where it comes from and how many seconds the server needs.'}</T>
        <Pressable onPress={() => testVoice('welcome')} style={btn} accessibilityRole="button"><T w="semibold" color={colors.white}>Play his welcome voice (expressive)</T></Pressable>
        <Pressable onPress={() => testVoice('reply')} style={btn} accessibilityRole="button"><T w="semibold" color={colors.white}>Play his answer voice (fast)</T></Pressable>
      </View>
      <Pressable onPress={() => router.push('/santa')} style={btn} accessibilityRole="button"><T w="semibold" color={colors.white}>Meet Santa</T></Pressable>
    </ScrollView>
  );
}
