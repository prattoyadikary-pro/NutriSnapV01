/**
 * NutriSnap colour palette.
 * A fresh green primary with soft, warm neutrals. Every key exists in both
 * light and dark so components can stay theme-agnostic.
 */

const palette = {
  green50: '#ECFDF3',
  green100: '#D1FADF',
  green400: '#4ADE80',
  green500: '#22C55E',
  green600: '#16A34A',
  green700: '#15803D',
  green800: '#166534',
  green900: '#0B3B22',
};

export type ThemeColors = {
  primary: string;
  primaryPressed: string;
  primarySoft: string; // tinted background for chips, highlights
  onPrimary: string; // text/icons on top of primary

  background: string;
  surface: string; // cards
  surfaceMuted: string; // inset areas inside cards
  border: string;

  text: string;
  textMuted: string;
  textSubtle: string;

  tabIconDefault: string;
  tabIconSelected: string;

  // Macro accents
  protein: string;
  carbs: string;
  fat: string;

  success: string;
  warning: string;
  danger: string;
};

export const Colors: { light: ThemeColors; dark: ThemeColors } = {
  light: {
    // Darker green so white button text and green links pass WCAG AA contrast (4.5:1).
    primary: palette.green700,
    primaryPressed: palette.green800,
    primarySoft: palette.green50,
    onPrimary: '#FFFFFF',

    background: '#F6F8F7',
    surface: '#FFFFFF',
    surfaceMuted: '#F1F5F3',
    border: '#E4EAE7',

    text: '#0F1A14',
    textMuted: '#4B5B53',
    textSubtle: '#5F6E66',

    tabIconDefault: '#6B7A72',
    tabIconSelected: palette.green700,

    protein: '#2563EB',
    carbs: '#B45309',
    fat: '#DB2777',

    success: palette.green700,
    warning: '#B45309',
    danger: '#B91C1C',
  },
  dark: {
    primary: palette.green400,
    primaryPressed: palette.green500,
    primarySoft: '#13291D',
    onPrimary: '#06200F',

    background: '#0F1412',
    surface: '#18201C',
    surfaceMuted: '#1F2924',
    border: '#26312B',

    text: '#EEF4F0',
    textMuted: '#A9B8B0',
    textSubtle: '#93A39B',

    tabIconDefault: '#5E6E66',
    tabIconSelected: palette.green400,

    protein: '#60A5FA',
    carbs: '#FBBF24',
    fat: '#F472B6',

    success: palette.green400,
    warning: '#FBBF24',
    danger: '#F87171',
  },
};
