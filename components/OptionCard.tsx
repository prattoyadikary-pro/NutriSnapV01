import { Ionicons } from '@expo/vector-icons';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = {
  title: string;
  description?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Custom artwork shown instead of the icon. */
  art?: ReactNode;
  selected: boolean;
  onPress: () => void;
};

/** A tappable choice card. Green border and a check that pops in when selected. */
export function OptionCard({ title, description, icon, art, selected, onPress }: Props) {
  const { colors, radius, spacing } = useTheme();
  const { reduced } = useMotion();
  const pop = useSharedValue(1);

  useEffect(() => {
    if (selected && !reduced) pop.value = withSequence(withTiming(0.94, { duration: 80 }), withSpring(1, Springs.bouncy));
  }, [selected, reduced, pop]);
  const checkStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <AnimatedPressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      haptic="selection"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: spacing.md,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
      }}>
      {art ??
        (icon ? (
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? colors.primary : colors.surfaceMuted,
            }}>
            <Ionicons name={icon} size={22} color={selected ? colors.onPrimary : colors.textMuted} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText variant="bodyStrong">{title}</ThemedText>
        {description ? (
          <ThemedText variant="caption" color="textMuted">
            {description}
          </ThemedText>
        ) : null}
      </View>
      <Animated.View style={checkStyle}>
        <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={selected ? colors.primary : colors.border} />
      </Animated.View>
    </AnimatedPressable>
  );
}
