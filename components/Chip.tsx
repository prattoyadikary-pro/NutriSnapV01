import { Pressable, type PressableProps } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

type Props = Omit<PressableProps, 'children'> & {
  label: string;
  selected?: boolean;
  /** 'radio' for one-of-many choices (meal type), 'button' for actions (quick picks). */
  role?: 'radio' | 'button';
};

/** Small rounded choice button. */
export function Chip({ label, selected = false, role = 'button', style, ...rest }: Props) {
  const { colors, spacing, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected, checked: selected } : { selected }}
      hitSlop={4}
      style={(state) => [
        {
          paddingVertical: 6,
          paddingHorizontal: spacing.sm,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          opacity: state.pressed ? 0.7 : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}>
      <ThemedText variant="caption" style={{ color: selected ? colors.primary : colors.textMuted, fontWeight: '600' }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}
