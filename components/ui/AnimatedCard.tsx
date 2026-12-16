import { BlurView } from 'expo-blur';
import { Platform, StyleSheet, type ViewProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = ViewProps & {
  /** Position in a list: cards fade and slide in one after another. */
  index?: number;
  /** "elevated" (default), "flat", "tinted" (soft green) or "glass" (frosted). */
  tone?: 'elevated' | 'flat' | 'tinted' | 'glass';
  /** Skip the entrance animation (e.g. when re-rendering a long list). */
  animate?: boolean;
  /** "slide" (fade + slide up, default) or "pop" (springy scale-in, for results appearing). */
  entrance?: 'slide' | 'pop';
};

/** A card that fades and slides in (staggered by `index`). Respects Reduce Motion. */
export function AnimatedCard({ index = 0, tone = 'elevated', animate = true, entrance = 'slide', style, children, ...rest }: Props) {
  const { colors, radius, spacing, isDark, shadow } = useTheme();
  const { enter, pop } = useMotion();
  const glass = tone === 'glass';

  return (
    <Animated.View
      entering={animate ? (entrance === 'pop' ? pop(index) : enter(index)) : undefined}
      style={[
        {
          backgroundColor: glass ? colors.glass : tone === 'tinted' ? colors.primarySoft : colors.surface,
          borderRadius: radius.lg,
          padding: spacing.md + 4,
          gap: spacing.sm,
          borderWidth: glass || isDark || tone === 'flat' ? 1 : 0,
          borderColor: glass ? colors.glassBorder : colors.border,
          overflow: glass ? 'hidden' : 'visible',
          boxShadow: tone === 'elevated' ? shadow('md') : glass ? shadow('sm') : undefined,
        },
        style,
      ]}
      {...rest}>
      {/* Real blur on iOS; Android blur is costly on low-end phones, so it uses the translucent fill only. */}
      {glass && Platform.OS === 'ios' ? (
        <BlurView intensity={30} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      ) : null}
      {children}
    </Animated.View>
  );
}
