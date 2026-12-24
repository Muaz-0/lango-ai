import React from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextProps, TextStyle, View, ViewStyle, StyleProp } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Rect, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { arFonts, colors, fonts, radius, shadow } from '@/lib/theme';
import { arDate, arTime, dirIcon, isRTL, latinDate, mostlyArabic, tr } from '@/lib/i18n';

export function tap(kind: 'light' | 'medium' | 'success' = 'light') {
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  } catch {}
}

type Weight = 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold';
const AR_LINE = 1.7;

/** Plain text inside a node, to pick the right font and direction. */
function textOf(c: React.ReactNode): string {
  if (typeof c === 'string' || typeof c === 'number') return String(c);
  if (Array.isArray(c)) return c.map(textOf).join('');
  return '';
}

/**
 * App text. Arabic text gets the Cairo font and a taller line so marks never clip.
 * Interface text follows the app language. Pass `content` for what the learner said or
 * should say (transcripts, corrections, prompts): it lines up by its own script, so English
 * reads left to right and Arabic right to left, whatever the app language is.
 */
export function T({ w = 'regular', size = 15, color = colors.ink, style, children, content, ...rest }: TextProps & { w?: Weight; size?: number; color?: string; content?: boolean }) {
  const ar = mostlyArabic(textOf(children));
  const base: TextStyle = { fontFamily: ar ? arFonts[w] : fonts[w], fontSize: size, color, lineHeight: Math.round(size * (ar ? AR_LINE : 1.45)) };
  const dir: TextStyle | null = content
    ? ar ? { textAlign: 'right', writingDirection: 'rtl' } : isRTL() ? { textAlign: 'left', writingDirection: 'ltr' } : null
    : !isRTL() ? null
    : ar ? { textAlign: 'right', writingDirection: 'rtl' }
    : { textAlign: 'right', writingDirection: 'ltr' };
  let fix: TextStyle | null = null;
  if (ar) {
    const lh = StyleSheet.flatten(style)?.lineHeight;
    if (lh != null && lh < size * AR_LINE) fix = { lineHeight: Math.round(size * AR_LINE) };
  }
  return <Text {...rest} style={[base, dir, style, fix]}>{children}</Text>;
}

/** Font and direction for a text box. `content` boxes follow the script of what is typed. */
export function inputText(value: string, placeholder = '', content = false): TextStyle {
  const ar = mostlyArabic(value || placeholder);
  if (content) {
    if (ar) return { fontFamily: arFonts.regular, textAlign: 'right', writingDirection: 'rtl' };
    return isRTL() ? { fontFamily: fonts.regular, textAlign: 'left', writingDirection: 'ltr' } : {};
  }
  if (!isRTL()) return ar ? { fontFamily: arFonts.regular } : {};
  return { fontFamily: ar ? arFonts.regular : fonts.regular, textAlign: 'right', writingDirection: ar ? 'rtl' : 'ltr' };
}

export function Card({ children, style, muted }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; muted?: boolean }) {
  return <View style={[styles.card, muted ? { backgroundColor: colors.cardMuted } : shadow, style]}>{children}</View>;
}

export function Button({ label, onPress, icon, variant = 'primary', loading, disabled, style }: {
  label: string; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap; variant?: 'primary' | 'secondary' | 'ghost' | 'dark';
  loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const bg = { primary: colors.brand, secondary: colors.brandSoft, ghost: 'transparent', dark: colors.ink }[variant];
  const fg = { primary: colors.white, secondary: colors.brand, ghost: colors.brand, dark: colors.white }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon ? <Ionicons name={dirIcon(icon)} size={19} color={fg} /> : null}
          <T w="semibold" size={16} color={fg}>{label}</T>
        </>
      )}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon, color = colors.brand, style }: { label: string; active?: boolean; onPress?: () => void; icon?: keyof typeof Ionicons.glyphMap; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={() => { tap(); onPress?.(); }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.chip, { borderColor: active ? color : colors.line, backgroundColor: active ? color : colors.card }, style]}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? colors.white : colors.inkSoft} /> : null}
      <T w="medium" size={14} color={active ? colors.white : colors.inkSoft}>{label}</T>
    </Pressable>
  );
}

export function Screen({ children, edges = ['top'] as const, style }: { children: React.ReactNode; edges?: readonly ('top' | 'bottom')[]; style?: StyleProp<ViewStyle> }) {
  return <SafeAreaView edges={edges as any} style={[{ flex: 1, backgroundColor: colors.bg, direction: isRTL() ? 'rtl' : 'ltr' }, style]}>{children}</SafeAreaView>;
}

export function Header({ title, right, onBack }: { title: string; right?: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const back = onBack || (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={styles.header}>
      <Pressable onPress={back} hitSlop={12} accessibilityLabel={tr('Back')} style={styles.headerBtn}>
        <Ionicons name={dirIcon('chevron-back')} size={26} color={colors.ink} />
      </Pressable>
      {/* A long title (French, German) takes a second line instead of being cut. */}
      <T w="semibold" size={17} numberOfLines={2} style={{ flex: 1, minWidth: 0, textAlign: 'center', lineHeight: 22 }}>{title}</T>
      <View style={styles.headerBtn}>{right}</View>
    </View>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 12 }}>
      <T w="bold" size={19}>{children}</T>
      {right}
    </View>
  );
}

/**
 * A section that opens on tap, for things most people do not need every time. Closed sections render
 * nothing inside, so they also cost nothing. `summary` shows the current value while closed.
 */
export function Collapse({ title, summary, icon, open: start = false, children, style }: {
  title: string;
  summary?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  open?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = React.useState(start);
  return (
    <View style={[{ marginTop: 12 }, style]}>
      <Pressable
        onPress={() => { tap(); setOpen((v) => !v); }}
        style={({ pressed }) => [ui.collapseHead, { opacity: pressed ? 0.85 : 1 }]}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={summary ? `${title}, ${summary}` : title}
      >
        {icon ? <Ionicons name={icon} size={18} color={colors.inkSoft} /> : null}
        <T w="semibold" size={15} style={{ flex: 1 }}>{title}</T>
        {summary && !open ? <T size={13} color={colors.inkSoft} numberOfLines={1} style={{ maxWidth: '50%' }}>{summary}</T> : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkFaint} />
      </Pressable>
      {open ? <View style={{ marginTop: 10 }}>{children}</View> : null}
    </View>
  );
}

const ui = StyleSheet.create({
  collapseHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.card, ...shadow },
});

export function Logo({ size = 64, color = colors.white, accent = colors.brand }: { size?: number; color?: string; accent?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Rect x="10" y="4" width="27" height="88" rx="13.5" fill={color} />
      <Path d="M43 75 C43.6 82.5 42.6 87.5 39.6 91.4 C38.8 92.5 39.5 93.2 40.8 93.1 C47.5 92.7 53.5 90.8 58 87.6 L52 80 Z" fill={color} />
      <Rect x="41" y="50" width="54" height="38" rx="19" fill={color} />
      <Circle cx="56" cy="69" r="4.2" fill={accent} />
      <Circle cx="68" cy="69" r="4.2" fill={accent} />
      <Circle cx="80" cy="69" r="4.2" fill={accent} />
    </Svg>
  );
}

export function ScoreRing({ score, size = 132, stroke = 12, color = colors.white, track = 'rgba(255,255,255,0.25)', label = tr('out of 10'), textColor = colors.white }: {
  score: number; size?: number; stroke?: number; color?: string; track?: string; label?: string; textColor?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, score / 10));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - pct)} strokeLinecap="round" />
      </Svg>
      <T w="extrabold" size={size * 0.27} color={textColor} style={{ lineHeight: size * 0.34 }}>{score.toFixed(1)}</T>
      <T size={12} color={textColor} style={{ opacity: 0.85 }}>{label}</T>
    </View>
  );
}

export function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
        <T w="medium" size={14} color={colors.inkSoft}>{label}</T>
        <T w="semibold" size={14}>{value.toFixed(1)}</T>
      </View>
      <View style={{ height: 8, borderRadius: 8, backgroundColor: colors.cardMuted, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(4, value * 10)}%`, height: '100%', borderRadius: 8, backgroundColor: color }} />
      </View>
    </View>
  );
}

export function IconBadge({ icon, color, bg, size = 46 }: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={size * 0.48} color={color} />
    </View>
  );
}

export const fmtTime = (s: number | null | undefined) => {
  if (s == null || !Number.isFinite(s)) return '';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

/** A day without the time, for ranges such as the weekly report. */
export const fmtDay = (t: number) => {
  const d = new Date(t);
  if (isRTL()) return arDate(d);
  const latin = latinDate(d);
  return latin ? latin.date : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

/** A time of day, the way each language writes it. */
export const fmtClock = (t: number) => {
  const d = new Date(t);
  if (isRTL()) return arTime(d);
  const latin = latinDate(d);
  return latin ? latin.time : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

export const fmtDate = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const y = new Date(); y.setDate(y.getDate() - 1);
  const ar = isRTL();
  const latin = latinDate(d);
  const time = ar ? arTime(d) : latin ? latin.time : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return tr('Today, {time}', { time });
  if (d.toDateString() === y.toDateString()) return tr('Yesterday, {time}', { time });
  if (ar) return `${arDate(d)}، ${time}`;
  if (latin) return `${latin.date}, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
};

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 18 },
  btn: { height: 56, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: 12, borderWidth: 1.5 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: colors.bg },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
