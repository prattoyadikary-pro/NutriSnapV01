import { Canvas, Group, LinearGradient, Path, Skia, usePathValue, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { Easing, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = {
  /** 0 to 1 (more than 1 shows a full glass). */
  level: number;
  width?: number;
  height?: number;
};

const WAVE_POINTS = 24;

/**
 * A glass that fills with water. The level rises with a spring and the surface sloshes in a wave
 * for a couple of seconds after each change, then settles, so nothing redraws while idle.
 * Everything runs on the UI thread. With Reduce Motion the surface stays flat.
 */
export function WaterGlass({ level, width = 72, height = 96 }: Props) {
  const { colors, gradients, isDark } = useTheme();
  const { reduced } = useMotion();

  // Glass outline: slightly narrower at the bottom.
  const inset = width * 0.12;
  const glass = useMemo(() => {
    const b = Skia.PathBuilder.Make();
    b.moveTo(2, 2);
    b.lineTo(width - 2, 2);
    b.lineTo(width - 2 - inset, height - 2);
    b.lineTo(2 + inset, height - 2);
    b.close();
    return b.build();
  }, [width, height, inset]);

  const fill = useSharedValue(0);
  const amp = useSharedValue(0);
  const phase = useSharedValue(0);
  useEffect(() => {
    const to = Math.max(0, Math.min(1, level));
    if (reduced) {
      fill.value = withTiming(to, { duration: 150 });
      return;
    }
    fill.value = withSpring(to, { ...Springs.gentle, damping: 14 });
    // Slosh: the wave jumps up, then calms down while it travels across the surface.
    amp.value = withSequence(withTiming(5, { duration: 120 }), withTiming(0, { duration: 2400, easing: Easing.out(Easing.quad) }));
    phase.value = withTiming(phase.value + Math.PI * 6, { duration: 2500, easing: Easing.out(Easing.quad) });
  }, [level, reduced, fill, amp, phase]);

  const water = usePathValue((b) => {
    'worklet';
    const top = height - 2 - fill.value * (height - 6);
    const t = phase.value;
    // Smaller waves when nearly empty or full, so the water never leaves the glass.
    const a = amp.value * Math.sin(Math.PI * Math.min(Math.max(fill.value, 0.08), 0.92));
    b.moveTo(0, height);
    for (let i = 0; i <= WAVE_POINTS; i++) {
      const x = (i / WAVE_POINTS) * width;
      const y = top + a * Math.sin((i / WAVE_POINTS) * Math.PI * 2 + t);
      b.lineTo(x, y);
    }
    b.lineTo(width, height);
    b.close();
  });

  return (
    <Canvas style={{ width, height }}>
      {/* Water, clipped to the glass shape. */}
      <Group clip={glass}>
        <Path path={glass} color={isDark ? 'rgba(255,255,255,0.04)' : 'rgba(2,132,199,0.06)'} />
        <Path path={water}>
          <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[...gradients.water]} />
        </Path>
      </Group>
      {/* Glass outline */}
      <Path path={glass} style="stroke" strokeWidth={3} strokeJoin="round" color={colors.water} opacity={0.7} />
    </Canvas>
  );
}
