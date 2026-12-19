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
  violet1: '#6A7DEB',
  violet2: '#7A4DAE',
  filler: '#FF8A00',
  fillerSoft: '#FFF3E3',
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
  // Darker text on the soft green and gold backgrounds, readable at small sizes.
  goodInk: '#138A47',
  goldInk: '#9A6B00',
  // Hints are violet, so they never look like a mistake (red) or a success (green).
  violetSoft: '#F3EEFA',
  violetLine: '#DCCDEE',
};

/** The mic button: brand pink when ready, dark while recording. Same on every screen that records. */
export const gradients = {
  mic: ['#F4477A', '#EC2D5E'] as const,
  recording: ['#1C2033', '#3A3F5C'] as const,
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

export const radius = { sm: 10, md: 16, lg: 22, xl: 28 };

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

export const CONTEXTS = [
  { key: 'casual', label: 'Casual', icon: 'people' },
  { key: 'professional', label: 'Professional', icon: 'briefcase' },
  { key: 'academic', label: 'Academic', icon: 'school' },
  { key: 'presentation', label: 'Presentation', icon: 'easel' },
] as const;

export type ContextKey = (typeof CONTEXTS)[number]['key'];
