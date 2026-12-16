import { useColorScheme } from 'react-native';

import { Colors, Gradients, Radius, Shadows, Spacing, Typography } from '@/constants/theme';

/** Current theme, following the phone's light/dark setting. */
export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return {
    isDark,
    colors: isDark ? Colors.dark : Colors.light,
    gradients: isDark ? Gradients.dark : Gradients.light,
    spacing: Spacing,
    radius: Radius,
    typography: Typography,
    /** Shadows only in light mode; dark mode uses borders. */
    shadow: (size: keyof typeof Shadows) => (isDark ? undefined : Shadows[size]),
  };
}

export type Theme = ReturnType<typeof useTheme>;
