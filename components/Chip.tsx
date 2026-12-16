import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useTheme } from '@/lib/useTheme';

type Props = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  selected?: boolean;
  /** 'radio' for one-of-many choices (meal type), 'button' for actions (quick picks). */
  role?: 'radio' | 'button';
  style?: StyleProp<ViewStyle>;
};

/** Small rounded choice button. */
export function Chip({ label, selected = false, role = 'button', style, ...rest }: Props) {
  const { colors, spacing, radius } = useTheme();
  return (
    <AnimatedPressable
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected, checked: selected } : { selected }}
      hitSlop={6}
      haptic="selection"
      pressScale={0.94}
      style={[{
        paddingVertical: 7,
        paddingHorizontal: spacing.sm + 2,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
      }, style]}
      {...rest}>
      <ThemedText variant="caption" style={{ color: selected ? colors.primary : colors.textMuted }}>
        {label}
      </ThemedText>
    </AnimatedPressable>
  );
}
