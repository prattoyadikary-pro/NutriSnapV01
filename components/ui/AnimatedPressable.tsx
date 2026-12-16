import * as Haptics from 'expo-haptics';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { PRESS_SCALE, Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';

const APressable = Animated.createAnimatedComponent(Pressable);

export type HapticKind = 'light' | 'medium' | 'selection' | 'none';

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Vibration on press-in. Default: a light tap. */
  haptic?: HapticKind;
  /** How far it shrinks when pressed (1 = not at all). */
  pressScale?: number;
};

export function haptic(kind: HapticKind | 'success' | 'warning') {
  // Haptics are a nice-to-have: never let them throw (e.g. web, or turned off).
  const run = () => {
    switch (kind) {
      case 'light':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      case 'medium':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      case 'selection':
        return Haptics.selectionAsync();
      case 'success':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      case 'warning':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      default:
        return undefined;
    }
  };
  run()?.catch(() => undefined);
}

/**
 * A Pressable that shrinks slightly with a spring and gives a light haptic tap.
 * With "Reduce Motion" on, it dims instead of shrinking.
 */
export function AnimatedPressable({
  haptic: kind = 'light',
  pressScale = PRESS_SCALE,
  onPressIn,
  onPressOut,
  style,
  disabled,
  ...rest
}: Props) {
  const { reduced } = useMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - pressed.value * 0.25 }
      : { transform: [{ scale: 1 - pressed.value * (1 - pressScale) }] },
  );

  return (
    <APressable
      disabled={disabled}
      onPressIn={(e) => {
        pressed.value = reduced ? withTiming(1, { duration: 80 }) : withSpring(1, Springs.snappy);
        if (!disabled) haptic(kind);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = reduced ? withTiming(0, { duration: 120 }) : withSpring(0, Springs.snappy);
        onPressOut?.(e);
      }}
      style={[style, animatedStyle]}
      {...rest}
    />
  );
}
