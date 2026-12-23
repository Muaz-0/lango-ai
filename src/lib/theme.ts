import { Platform } from 'react-native';

export const colors = {
  brand: '#EC2D5E',
  brandDark: '#C81E4C',
  brandSoft: '#FDE8EE',
  bg: '#F6F6F9',
  card: '#FFFFFF',
  cardMuted: '#F2F2F6',
  ink: '#1C2033',
  inkSoft: '#5B6075',
  inkFaint: '#9A9EB0',
  line: '#E8E8EE',
  white: '#FFFFFF',
  accent: '#2563EB', // the second accent, always solid
  accentSoft: '#E8F0FE',
  // A light, bright yellow: for icons, bars and soft backgrounds. Words on it are written in `ink`, never in yellow.
  filler: '#F5BC00',
  fillerSoft: '#FFF7D6',
  fillerMark: '#FFE58A',
  grammar: '#E5383B',
  grammarSoft: '#FDECEC',
  pron: '#A24FE0',
  pronSoft: '#F4EAFD',
  vocab: '#1E88E5',
  vocabSoft: '#E7F1FD',
  good: '#22B55E',
  goodSoft: '#E6F7EE',
  gold: '#F5B400',
  goldSoft: '#FFF8E1',
};

export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  extrabold: 'Poppins_800ExtraBold',
};

/** Arabic text uses Cairo, which pairs well with Poppins. */
export const arFonts = {
  regular: 'Cairo_400Regular',
  medium: 'Cairo_500Medium',
  semibold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
  extrabold: 'Cairo_800ExtraBold',
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };

/** One spacing scale for every screen: 4, 8, 12, 16, 20, 24, 32. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };

/** Type scale. Screen titles, section titles, card titles, body, captions. */
export const type = { display: 30, title: 24, section: 18, cardTitle: 16, body: 15, small: 13, caption: 12 };

/** Animation lengths in milliseconds: quick feedback, a normal change, an entrance. */
export const motion = { fast: 140, base: 220, enter: 380 };

export const shadow = Platform.select({
  web: { boxShadow: '0 6px 20px rgba(28,32,51,0.06)' } as object,
  default: {
    shadowColor: '#1C2033',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
}) as object;

/** A deeper shadow for floating things: the tab bar and the mic. */
export const shadowLg = Platform.select({
  web: { boxShadow: '0 12px 32px rgba(28,32,51,0.12)' } as object,
  default: {
    shadowColor: '#1C2033',
    shadowOpacity: 0.12,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
}) as object;

export const CONTEXTS = [
  { key: 'casual', label: 'Casual', icon: 'people' },
  { key: 'professional', label: 'Professional', icon: 'briefcase' },
  { key: 'academic', label: 'Academic', icon: 'school' },
  { key: 'presentation', label: 'Presentation', icon: 'easel' },
] as const;

export type ContextKey = (typeof CONTEXTS)[number]['key'];
