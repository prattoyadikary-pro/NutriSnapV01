import { BlurMask, Canvas, Group, Path, Skia, SweepGradient, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useDerivedValue, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { ThemedText } from '@/components/ThemedText';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Springs } from '@/constants/motion';
import { useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = { eaten: number; target: number; size?: number };

const STROKE = 18;

/**
 * Big Skia ring: calories eaten against the target, drawn with a gradient that sweeps
 * to the new value when meals change (on the UI thread). Over target: the ring turns orange.
 */
export function CalorieRing({ eaten, target, size = 210 }: Props) {
  const { colors, gradients } = useTheme();
  const { t } = useI18n();
  const { reduced } = useMotion();

  const progress = target > 0 ? eaten / target : 0;
  const over = eaten > target && target > 0;
  const remaining = Math.round(target - eaten);

  const fill = useSharedValue(0);
  useEffect(() => {
    const to = Math.min(progress, 1);
    fill.value = reduced ? withTiming(to, { duration: 150 }) : withSpring(to, { ...Springs.gentle, damping: 22 });
  }, [progress, reduced, fill]);
  // A small minimum so the rounded cap shows as soon as anything is eaten.
  const end = useDerivedValue(() => (fill.value > 0.001 ? Math.max(fill.value, 0.01) : 0));

  const c = size / 2;
  const r = (size - STROKE) / 2 - 4;
  const ring = useMemo(() => Skia.Path.Circle(c, c, r), [c, r]);
  const ringColors = [...(over ? gradients.ringOver : gradients.ring)];

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('ring.a11y', {
        eaten: Math.round(eaten),
        target: Math.round(target),
        rest: over ? t('ring.a11yOver', { n: -remaining }) : t('ring.a11yRemaining', { n: remaining }),
      })}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Canvas style={{ position: 'absolute', width: size, height: size }}>
        <Path path={ring} style="stroke" strokeWidth={STROKE} color={colors.surfaceMuted} />
        {/* Start at 12 o'clock. */}
        <Group origin={vec(c, c)} transform={[{ rotate: -Math.PI / 2 }]}>
          {/* Soft glow under the arc. */}
          <Path path={ring} style="stroke" strokeWidth={STROKE} strokeCap="round" start={0} end={end} opacity={0.35}>
            <SweepGradient c={vec(c, c)} colors={ringColors} />
            <BlurMask blur={8} style="normal" />
          </Path>
          <Path path={ring} style="stroke" strokeWidth={STROKE} strokeCap="round" start={0} end={end}>
            <SweepGradient c={vec(c, c)} colors={ringColors} />
          </Path>
        </Group>
      </Canvas>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ alignItems: 'center' }}>
        <AnimatedNumber value={Math.abs(remaining)} variant="display" fromZero={false} />
        <ThemedText variant="caption" color="textMuted">
          {over ? t('ring.over') : t('ring.remaining')}
        </ThemedText>
        <ThemedText variant="caption" color="textSubtle" style={{ marginTop: 2 }}>
          {Math.round(eaten).toLocaleString('en-US')} / {Math.round(target).toLocaleString('en-US')}
        </ThemedText>
      </View>
    </View>
  );
}
