import { View, type ViewProps } from 'react-native';

import { useTheme } from '@/lib/useTheme';

type Props = ViewProps & {
  /** "elevated" (default) has a soft shadow; "tinted" uses the soft green fill. */
  tone?: 'elevated' | 'flat' | 'tinted';
};

export function Card({ tone = 'elevated', style, ...rest }: Props) {
  const { colors, radius, spacing, isDark } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: tone === 'tinted' ? colors.primarySoft : colors.surface,
          borderRadius: radius.lg,
          padding: spacing.md + 4,
          borderWidth: isDark || tone === 'flat' ? 1 : 0,
          borderColor: colors.border,
          gap: spacing.sm,
        },
        tone === 'elevated' &&
          !isDark && { boxShadow: '0px 4px 16px rgba(15, 26, 20, 0.06)' },
        style,
      ]}
      {...rest}
    />
  );
}
