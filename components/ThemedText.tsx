import { Text, type TextProps } from 'react-native';

import { SystemFont, SystemWeights, type ThemeColors, type TypographyVariant } from '@/constants/theme';
import { useLang } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

type Props = TextProps & {
  variant?: TypographyVariant;
  /** A key from the theme palette, e.g. "textMuted" or "primary". */
  color?: keyof ThemeColors;
};

export function ThemedText({ variant = 'body', color = 'text', style, ...rest }: Props) {
  const { colors, typography } = useTheme();
  const lang = useLang();
  // Nunito has no Bengali letters: Bangla uses the system font at the same weight.
  const font = lang === 'bn' ? { fontFamily: SystemFont, fontWeight: SystemWeights[variant] } : null;
  return <Text style={[typography[variant], font, { color: colors[color] }, style]} {...rest} />;
}
