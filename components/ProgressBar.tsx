import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = {
  /** 0 to 1. */
  progress: number;
  height?: number;
  /** Solid colour instead of the green gradient. */
  color?: string;
};

/** Horizontal progress bar that fills with a spring (a short fade-in step with Reduce Motion). */
export function ProgressBar({ progress, height = 8, color }: Props) {
  const { colors, gradients, radius } = useTheme();
  const { reduced } = useMotion();
  const clamped = Math.max(0, Math.min(1, progress));
  const fill = useSharedValue(0);

  useEffect(() => {
    fill.value = reduced ? withTiming(clamped, { duration: 120 }) : withSpring(clamped, Springs.gentle);
  }, [clamped, reduced, fill]);

  // Runs on the UI thread; one small view, so the layout cost per frame is tiny.
  const style = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', borderRadius: radius.pill, overflow: 'hidden' }, style]}>
        {color ? (
          <View style={{ flex: 1, backgroundColor: color }} />
        ) : (
          <LinearGradient colors={gradients.ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        )}
      </Animated.View>
    </View>
  );
}
