import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/components/ui/AnimatedPressable';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/** Pull distance at which letting go refreshes (matches the system's threshold closely). */
const TRIGGER = 70;

/**
 * Custom pull-to-refresh: a leaf that grows and turns as you pull, then spins while loading.
 * iOS shows it during the pull; Android has no overscroll, so it appears only while refreshing.
 */
export function RefreshIndicator({ pull, refreshing }: { pull: SharedValue<number>; refreshing: boolean }) {
  const { colors, shadow } = useTheme();
  const { reduced } = useMotion();
  const spin = useSharedValue(0);

  // A small tick when the pull passes the "let go to refresh" point.
  useAnimatedReaction(
    () => pull.value >= TRIGGER,
    (past, before) => {
      if (past && before === false) scheduleOnRN(haptic, 'light');
    },
  );

  useEffect(() => {
    if (refreshing && !reduced) {
      spin.value = 0;
      spin.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(spin);
      spin.value = 0;
    }
  }, [refreshing, reduced, spin]);

  const style = useAnimatedStyle(() => {
    const p = refreshing ? 1 : Math.min(pull.value / TRIGGER, 1);
    const visible = Platform.OS === 'ios' ? p : refreshing ? 1 : 0;
    const turn = refreshing ? spin.value * 360 : p * 220;
    return {
      opacity: visible,
      transform: [
        { translateY: refreshing ? 8 : Math.min(pull.value, TRIGGER + 20) * 0.5 - 24 },
        { scale: reduced ? 1 : interpolate(visible, [0, 1], [0.5, 1]) },
        { rotate: reduced ? '0deg' : `${turn}deg` },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          position: 'absolute',
          alignSelf: 'center',
          top: 4,
          zIndex: 10,
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          boxShadow: shadow('md'),
        },
        style,
      ]}>
      <Ionicons name="leaf" size={20} color={colors.primary} />
    </Animated.View>
  );
}

