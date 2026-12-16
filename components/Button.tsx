import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useTheme } from '@/lib/useTheme';

type Props = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: keyof typeof Ionicons.glyphMap;
  /** Shows a spinner and blocks presses. */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Main button: gradient pill (primary), soft green (secondary) or text only (ghost). Springs and taps on press. */
export function Button({ title, variant = 'primary', icon, disabled, loading = false, style, ...rest }: Props) {
  const { colors, gradients, radius, spacing, shadow } = useTheme();
  const isPrimary = variant === 'primary';
  const fg = isPrimary ? colors.onPrimary : colors.primary;
  const blocked = disabled || loading;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!blocked, busy: loading }}
      disabled={blocked}
      haptic={isPrimary ? 'medium' : 'light'}
      style={[
        {
          minHeight: 52,
          borderRadius: radius.pill,
          paddingHorizontal: spacing.lg,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          backgroundColor: isPrimary ? colors.primary : variant === 'secondary' ? colors.primarySoft : 'transparent',
          opacity: disabled ? 0.5 : 1,
          boxShadow: isPrimary && !disabled ? shadow('glow') : undefined,
        },
        style,
      ]}
      {...rest}>
      {isPrimary ? <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
        <ThemedText variant="bodyStrong" style={{ color: fg }}>
          {title}
        </ThemedText>
      </View>
    </AnimatedPressable>
  );
}
