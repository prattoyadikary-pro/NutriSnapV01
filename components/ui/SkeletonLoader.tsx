import { useEffect } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type BoneProps = { width?: DimensionValue; height?: number; radius?: number };

/** One grey placeholder block with a soft pulse (a still block with Reduce Motion). */
export function Bone({ width = '100%', height = 16, radius }: BoneProps) {
  const { colors, radius: r } = useTheme();
  const { reduced } = useMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    pulse.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [reduced, pulse]);

  const style = useAnimatedStyle(() => ({ opacity: 0.55 + pulse.value * 0.45 }));
  return <Animated.View style={[{ width, height, borderRadius: radius ?? r.sm, backgroundColor: colors.surfaceMuted }, style]} />;
}

/** Ready-made skeletons for common layouts while data loads. */
export function SkeletonLoader({ kind = 'list', rows = 3 }: { kind?: 'list' | 'card' | 'ring'; rows?: number }) {
  const { colors, spacing, radius } = useTheme();
  if (kind === 'ring') {
    return (
      <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md }}>
        <Bone width={200} height={200} radius={100} />
        <Bone width="80%" height={10} />
        <Bone width="80%" height={10} />
      </View>
    );
  }
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ gap: spacing.sm }}>
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            padding: spacing.sm,
            borderRadius: radius.lg,
            backgroundColor: colors.surface,
          }}>
          {kind === 'list' ? <Bone width={52} height={52} radius={radius.sm} /> : null}
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Bone width="70%" height={14} />
            <Bone width="45%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}
