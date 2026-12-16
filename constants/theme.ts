/**
 * NutriSnap design system: colours, gradients, spacing, radius, shadows, glass and fonts.
 *
 * Contrast rule: every text colour passes WCAG AA (4.5:1) on background, surface and surfaceMuted,
 * and white text on `primary` passes too. Decorative colours (gradients, accents used as fills)
 * may be brighter. Check with scratchpad contrast script or any WCAG checker when changing these.
 */
import { Platform, type TextStyle } from 'react-native';

const palette = {
  green50: '#ECFDF3',
  green100: '#D1FADF',
  green300: '#86EFAC',
  green400: '#4ADE80',
  green500: '#22C55E',
  green600: '#16A34A',
  green700: '#15803D',
  green800: '#166534',
  green950: '#052E16',
  orange400: '#FB923C',
  orange500: '#F97316',
  orange700: '#C2410C',
};

export type ThemeColors = {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  /** Warm highlight (streaks, achievements). `accentText` is the readable text version. */
  accent: string;
  accentText: string;
  accentSoft: string;

  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  /** Frosted glass fill (used over gradients or with a blur). */
  glass: string;
  glassBorder: string;

  text: string;
  textMuted: string;
  textSubtle: string;

  tabIconDefault: string;
  tabIconSelected: string;

  protein: string;
  carbs: string;
  fat: string;
  fibre: string;
  water: string;

  success: string;
  warning: string;
  danger: string;
};

export const Colors: { light: ThemeColors; dark: ThemeColors } = {
  light: {
    primary: palette.green700,
    primaryPressed: palette.green800,
    primarySoft: palette.green50,
    onPrimary: '#FFFFFF',
    accent: palette.orange500,
    accentText: palette.orange700,
    accentSoft: '#FFF4EC',

    background: '#F5F8F6',
    surface: '#FFFFFF',
    surfaceMuted: '#EFF4F1',
    border: '#E1E9E4',
    glass: 'rgba(255,255,255,0.72)',
    glassBorder: 'rgba(255,255,255,0.9)',

    text: '#0E1A13',
    textMuted: '#465850',
    textSubtle: '#5D6D65',

    tabIconDefault: '#6B7A72',
    tabIconSelected: palette.green700,

    protein: '#2563EB',
    carbs: '#B45309',
    fat: '#DB2777',
    fibre: palette.green700,
    water: '#0284C7',

    success: palette.green700,
    warning: '#B45309',
    danger: '#B91C1C',
  },
  dark: {
    primary: palette.green400,
    primaryPressed: palette.green500,
    primarySoft: '#11261A',
    onPrimary: palette.green950,
    accent: palette.orange400,
    accentText: palette.orange400,
    accentSoft: '#2A1A0E',

    background: '#0A0F0C',
    surface: '#131A16',
    surfaceMuted: '#1B241F',
    border: '#25302A',
    glass: 'rgba(28,36,31,0.72)',
    glassBorder: 'rgba(255,255,255,0.08)',

    text: '#EEF5F0',
    textMuted: '#AAB9B1',
    textSubtle: '#93A39B',

    tabIconDefault: '#7C8C84',
    tabIconSelected: palette.green400,

    protein: '#60A5FA',
    carbs: '#FBBF24',
    fat: '#F472B6',
    fibre: palette.green400,
    water: '#38BDF8',

    success: palette.green400,
    warning: '#FBBF24',
    danger: '#F87171',
  },
};

/** Soft gradients (decorative: don't put small text on the light ends). */
export const Gradients = {
  light: {
    primary: [palette.green700, palette.green800] as const,
    ring: [palette.green400, palette.green600, '#0D9488'] as const,
    // Above target is shown in warm amber, never red: eating more isn't a warning.
    ringOver: ['#FBBF24', palette.orange400] as const,
    hero: ['#E7F8EE', '#F5F8F6'] as const,
    accent: [palette.orange400, palette.orange500] as const,
    water: ['#7DD3FC', '#0284C7'] as const,
  },
  dark: {
    primary: [palette.green400, palette.green500] as const,
    ring: [palette.green300, palette.green500, '#2DD4BF'] as const,
    ringOver: ['#FCD34D', palette.orange400] as const,
    hero: ['#0F2418', '#0A0F0C'] as const,
    accent: [palette.orange400, palette.orange500] as const,
    water: ['#7DD3FC', '#0EA5E9'] as const,
  },
};

/** 4-pt spacing scale. */
export const Spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const Radius = { sm: 10, md: 16, lg: 22, xl: 30, pill: 999 } as const;

/** Shadow scale (light mode; dark mode uses borders instead). */
export const Shadows = {
  none: undefined,
  sm: '0px 1px 3px rgba(14, 26, 19, 0.06), 0px 1px 2px rgba(14, 26, 19, 0.04)',
  md: '0px 6px 20px rgba(14, 26, 19, 0.07)',
  lg: '0px 14px 36px rgba(14, 26, 19, 0.12)',
  glow: '0px 8px 24px rgba(21, 128, 61, 0.28)',
} as const;

/**
 * Nunito: a modern rounded font, loaded in app/_layout.tsx with expo-font.
 * Custom fonts on Android ignore fontWeight, so each weight is its own family.
 * Bangla text uses the system font (Nunito has no Bengali letters).
 */
export const Fonts = {
  regular: 'Nunito_400Regular',
  semibold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  extrabold: 'Nunito_800ExtraBold',
} as const;

const system = Platform.select({ ios: 'System', android: 'sans-serif', default: undefined });

export const Typography = {
  display: { fontFamily: Fonts.extrabold, fontSize: 36, lineHeight: 42, letterSpacing: -0.5 },
  title: { fontFamily: Fonts.extrabold, fontSize: 30, lineHeight: 36, letterSpacing: -0.3 },
  heading: { fontFamily: Fonts.bold, fontSize: 20, lineHeight: 26 },
  subheading: { fontFamily: Fonts.bold, fontSize: 17, lineHeight: 24 },
  body: { fontFamily: Fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: Fonts.bold, fontSize: 16, lineHeight: 24 },
  caption: { fontFamily: Fonts.semibold, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: Fonts.bold, fontSize: 13, lineHeight: 18, letterSpacing: 0.6, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;

/** Weights for the system font, used for Bangla text. */
export const SystemWeights: Record<keyof typeof Typography, TextStyle['fontWeight']> = {
  display: '800',
  title: '800',
  heading: '700',
  subheading: '700',
  body: '400',
  bodyStrong: '700',
  caption: '600',
  label: '700',
};
export const SystemFont = system;

export type TypographyVariant = keyof typeof Typography;
