import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/Colors';
import { Radius, Spacing, Typography } from '@/constants/Layout';

/** Current theme, following the phone's light/dark setting. */
export function useTheme() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return {
    isDark,
    colors: isDark ? Colors.dark : Colors.light,
    spacing: Spacing,
    radius: Radius,
    typography: Typography,
  };
}

export type Theme = ReturnType<typeof useTheme>;
