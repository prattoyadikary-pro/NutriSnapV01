import { Text, type TextProps } from 'react-native';

import type { TypographyVariant } from '@/constants/Layout';
import type { ThemeColors } from '@/constants/Colors';
import { useTheme } from '@/lib/useTheme';

type Props = TextProps & {
  variant?: TypographyVariant;
  /** A key from the theme palette, e.g. "textMuted" or "primary". */
  color?: keyof ThemeColors;
};

export function ThemedText({ variant = 'body', color = 'text', style, ...rest }: Props) {
  const { colors, typography } = useTheme();
  return <Text style={[typography[variant], { color: colors[color] }, style]} {...rest} />;
}
