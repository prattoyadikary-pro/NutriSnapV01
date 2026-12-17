import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/**
 * Streak flame: flickers while a streak is alive, with a warm glow behind it.
 * Grey and still when the streak is 0, or still with Reduce Motion.
 */
export function StreakFlame({ streak, size = 28 }: { streak: number; size?: number }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const alive = streak > 0;
  const flicker = useSharedValue(0);
  const pop = useSharedValue(alive ? 1 : 0.9);

  useEffect(() => {
    if (!alive || reduced) {
      cancelAnimation(flicker);
      flicker.value = 0;
      return;
    }
    // Uneven rhythm so it looks like a real flame, not a metronome.
    flicker.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 260, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.3, { duration: 200, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.8, { duration: 320, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 280, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
    );
    return () => cancelAnimation(flicker);
  }, [alive, reduced, flicker]);

  // A little pop each time the streak number changes.
  useEffect(() => {
    if (reduced) return;
    pop.value = withSequence(withTiming(0.92, { duration: 80 }), withSpring(1, Springs.bouncy));
  }, [streak, reduced, pop]);

  const flame = useAnimatedStyle(() => ({
    transform: [
      { scale: pop.value },
      { translateY: size * 0.15 },
      { scaleY: 1 + flicker.value * 0.12 },
      { scaleX: 1 - flicker.value * 0.05 },
      { rotate: `${(flicker.value - 0.5) * 6}deg` },
      { translateY: -size * 0.15 },
    ],
  }));
  const glow = useAnimatedStyle(() => ({ opacity: 0.25 + flicker.value * 0.25, transform: [{ scale: 1 + flicker.value * 0.15 }] }));

  return (
    <View style={{ width: size + 12, height: size + 12, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {alive ? (
        <Animated.View
          style={[{ position: 'absolute', width: size + 10, height: size + 10, borderRadius: (size + 10) / 2, backgroundColor: colors.accent }, glow]}
        />
      ) : null}
      <Animated.View style={flame}>
        <Ionicons name="flame" size={size} color={alive ? colors.accent : colors.textSubtle} />
      </Animated.View>
    </View>
  );
}
