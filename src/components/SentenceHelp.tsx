// Two small helpers on a corrected sentence: why the change was made, and the sentence in the
// learner's native language. Both are asked for only when tapped, then kept with the correction.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { NATIVE_NAMES } from './NativePicker';
import { agentTranslate, FriendlyError, practiceExplain } from '@/lib/api';
import { ensureAiConsent, hasAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { categoryName, diffRange } from '@/lib/skillText';
import { colors, radius } from '@/lib/theme';
import { getLang, getNative, tr } from '@/lib/i18n';
import type { Target } from '@/lib/target';
import type { SkillCategory, Translated } from '@/lib/types';

export type HelpKind = 'why' | 'tr';

/** The two icons, for the top corner of a sentence card. */
export function HelpIcons({ open, onToggle, canTranslate }: { open: HelpKind | null; onToggle: (k: HelpKind) => void; canTranslate: boolean }) {
  return (
    <View style={styles.icons}>
      <Pressable onPress={() => { tap(); onToggle('why'); }} hitSlop={8} style={[styles.icon, open === 'why' && { backgroundColor: colors.goldSoft }]} accessibilityRole="button" accessibilityLabel={tr('Why this correction')} accessibilityState={{ expanded: open === 'why' }}>
        <Ionicons name={open === 'why' ? 'bulb' : 'bulb-outline'} size={17} color={colors.gold} />
      </Pressable>
      {canTranslate ? (
        <Pressable onPress={() => { tap(); onToggle('tr'); }} hitSlop={8} style={[styles.icon, open === 'tr' && { backgroundColor: colors.vocabSoft }]} accessibilityRole="button" accessibilityLabel={tr('Translate this sentence')} accessibilityState={{ expanded: open === 'tr' }}>
          <Ionicons name="language" size={17} color={colors.vocab} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A sentence with the words that changed marked. */
export function Diff({ text, range, good, size = 14 }: { text: string; range: [number, number] | null; good?: boolean; size?: number }) {
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  const color = good ? colors.good : colors.grammar;
  const bg = good ? colors.goodSoft : colors.grammarSoft;
  return (
    <T size={size} style={{ flex: 1 }} content>
      {tokens.map((w, i) => {
        const hit = range && i >= range[0] && i < range[1];
        return <Text key={i} style={hit ? { color, backgroundColor: bg, fontWeight: '700' } : null}>{w}{i < tokens.length - 1 ? ' ' : ''}</Text>;
      })}
    </T>
  );
}

type Props = {
  open: HelpKind | null;
  onClose: () => void;
  target: Target;
  quote: string;
  fix: string;
  /** The fix may only be shown once the learner has it (said it, or asked for the answer). */
  showFix: boolean;
  explanation: string;
  /** The language the saved explanation is in. Unknown for older sessions. */
  explainedIn?: string;
  category?: SkillCategory;
  why?: Translated;
  tr?: Translated;
  onSave: (patch: { why?: Translated; tr?: Translated }) => void;
  /** Always open, as part of a page (no close button). */
  fixed?: boolean;
};

export function SentenceHelp(p: Props) {
  if (p.open === 'why') return <Why {...p} />;
  if (p.open === 'tr') return <Translation {...p} />;
  return null;
}

function Shell({ tone, title, onClose, fixed, children }: { tone: 'gold' | 'blue'; title: string; onClose: () => void; fixed?: boolean; children: React.ReactNode }) {
  return (
    <View style={[styles.panel, { backgroundColor: tone === 'gold' ? colors.goldSoft : colors.vocabSoft }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <T w="semibold" size={12} color={tone === 'gold' ? colors.gold : colors.vocab} style={{ flex: 1 }}>{title}</T>
        {fixed ? null : (
          <Pressable onPress={() => { tap(); onClose(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Close')}>
            <Ionicons name="close" size={17} color={colors.inkSoft} />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

/**
 * Loads text once: shows what is already kept, otherwise asks and keeps the answer.
 * The sentence goes to the AI services, so the person's permission is checked first. `auto` is false
 * when the panel was not opened by a tap and permission is still needed: then it waits for `start`.
 */
function useOnce(kept: string | null, ask: () => Promise<string>, keep: (text: string) => void, auto: boolean, onRefused: () => void) {
  const { profile, patchProfile } = useStore();
  const [text, setText] = useState(kept);
  const [error, setError] = useState('');
  const [round, setRound] = useState(auto ? 1 : 0);
  const who = useRef({ profile, patchProfile });
  useEffect(() => { who.current = { profile, patchProfile }; });
  useEffect(() => {
    if (text || !round) return;
    let live = true;
    ensureAiConsent(who.current.profile, who.current.patchProfile)
      .then((ok) => {
        if (!ok) {
          if (live) { setRound(0); onRefused(); }
          return;
        }
        return ask().then((t) => {
          // Kept even if the panel was closed meanwhile, so it is never asked for twice.
          keep(t);
          if (live) setText(t);
        });
      })
      .catch((e) => { if (live) setError(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.')); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  return { text, error, waiting: !text && !round, start: () => { setError(''); setRound((r) => r + 1); }, retry: () => { setError(''); setRound((r) => r + 1); } };
}

function Status({ error, retry, waiting, start }: { error: string; retry: () => void; waiting?: boolean; start?: () => void }) {
  if (waiting && start) {
    return (
      <Pressable onPress={() => { tap(); start(); }} hitSlop={8} accessibilityRole="button" style={{ marginTop: 8, alignSelf: 'flex-start' }}>
        <T w="semibold" size={13} color={colors.brand}>{tr('Explain this correction')}</T>
      </Pressable>
    );
  }
  if (!error) return <ActivityIndicator size="small" color={colors.inkSoft} style={{ alignSelf: 'flex-start', marginTop: 8 }} />;
  return (
    <View style={{ marginTop: 6 }}>
      <T size={13} color={colors.grammar}>{error}</T>
      <Pressable onPress={() => { tap(); retry(); }} hitSlop={8} accessibilityRole="button" style={{ marginTop: 4 }}>
        <T w="semibold" size={13} color={colors.brand}>{tr('Try again')}</T>
      </Pressable>
    </View>
  );
}

function Why(p: Props) {
  const native = getNative();
  // New sessions come with the explanation in the native language. An older one, or one written in
  // another language, is asked for once.
  const kept = p.why?.lang === native && p.why.src === p.fix ? p.why.text : (p.explainedIn ?? getLang()) === native && p.explanation ? p.explanation : null;
  const { profile } = useStore();
  // Opened by a tap: ask straight away. As a fixed part of a page: only when permission was already given.
  const [auto] = useState(() => !p.fixed || hasAiConsent(profile));
  const { text, error, retry, waiting, start } = useOnce(kept, () => practiceExplain(p.target, native, p.quote, p.fix).then((r) => r.why), (t) => p.onSave({ why: { lang: native, text: t, src: p.fix } }), auto, () => { if (!p.fixed) p.onClose(); });
  const d = diffRange(p.quote, p.fix);
  return (
    <Shell tone="gold" title={p.category && !p.fixed ? `${tr('Why this correction')} · ${categoryName(p.category)}` : tr('Why this correction')} onClose={p.onClose} fixed={p.fixed}>
      <View style={styles.line}>
        <Ionicons name="close-circle" size={16} color={colors.grammar} style={{ marginTop: 2 }} />
        <Diff text={p.quote} range={d?.before ?? null} />
      </View>
      {p.showFix ? (
        <View style={styles.line}>
          <Ionicons name="checkmark-circle" size={16} color={colors.good} style={{ marginTop: 2 }} />
          <Diff text={p.fix} range={d?.after ?? null} good />
        </View>
      ) : null}
      {text ? <T size={14} style={{ marginTop: 8, lineHeight: 21 }} content>{text}</T> : <Status error={error} retry={retry} waiting={waiting} start={start} />}
    </Shell>
  );
}

function Translation(p: Props) {
  const native = getNative();
  const source = p.showFix ? p.fix : p.quote;
  const kept = p.tr?.lang === native && p.tr.src === source ? p.tr.text : null;
  const { text, error, retry } = useOnce(kept, () => agentTranslate(source, native), (t) => p.onSave({ tr: { lang: native, text: t, src: source } }), true, p.onClose);
  return (
    <Shell tone="blue" title={tr('In {language}', { language: NATIVE_NAMES[native] })} onClose={p.onClose}>
      <T size={12} color={colors.inkSoft} style={{ marginTop: 6 }} content>{source}</T>
      {text ? <T w="medium" size={15} style={{ marginTop: 4, lineHeight: 23 }} content>{text}</T> : <Status error={error} retry={retry} />}
    </Shell>
  );
}

const styles = StyleSheet.create({
  icons: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  panel: { marginTop: 10, borderRadius: radius.md, padding: 12 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
});
