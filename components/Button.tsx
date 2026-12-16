import { Ionicons } from '@expo/vector-icons';
import { Pressable, type PressableProps, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

type Props = Omit<PressableProps, 'children'> & {
  title: string;
  variant?: 'primary' | 'secondary';
  icon?: keyof typeof Ionicons.glyphMap;
};

export function Button({ title, variant = 'primary', icon, disabled, style, ...rest }: Props) {
  const { colors, radius, spacing } = useTheme();
  const isPrimary = variant === 'primary';
  const fg = isPrimary ? colors.onPrimary : colors.primary;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={(state) => [
        {
          minHeight: 52,
          borderRadius: radius.pill,
          paddingHorizontal: spacing.lg,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isPrimary
            ? state.pressed
              ? colors.primaryPressed
              : colors.primary
            : colors.primarySoft,
          opacity: disabled ? 0.5 : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
        <ThemedText variant="bodyStrong" style={{ color: fg }}>
          {title}
        </ThemedText>
      </View>
    </Pressable>
  );
}
