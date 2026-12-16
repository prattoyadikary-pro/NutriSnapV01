import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/lib/useTheme';

const PIECES = 36;

/** Small seeded random (mulberry32), so each burst looks different but rendering stays pure. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A short burst of falling confetti (UI thread only). Render nothing when Reduce Motion is on. */
export function Confetti({ run }: { run: number }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const palette = [colors.primary, colors.accent, colors.water, colors.fat, colors.carbs, '#FACC15'];
  const pieces = useMemo(() => {
    const rnd = seeded(run * 7919 + 1);
    return Array.from({ length: PIECES }, (_, i) => ({
        x: rnd() * width,
        drift: (rnd() - 0.5) * 120,
        delay: rnd() * 350,
        duration: 1600 + rnd() * 1000,
        spin: (rnd() - 0.5) * 720,
        size: 6 + rnd() * 6,
        round: i % 3 === 0,
        color: palette[i % palette.length],
      }));
    // New pieces for each burst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, width]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Piece key={`${run}-${i}`} {...p} height={height} />
      ))}
    </View>
  );
}

function Piece({ x, drift, delay, duration, spin, size, round, color, height }: { x: number; drift: number; delay: number; duration: number; spin: number; size: number; round: boolean; color: string; height: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.quad) }));
  }, [t, delay, duration]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.85 ? 1 : (1 - t.value) / 0.15,
    transform: [{ translateX: x + drift * t.value }, { translateY: -40 + (height * 0.9 + 40) * t.value }, { rotate: `${spin * t.value}deg` }],
  }));
  return <Animated.View style={[{ position: 'absolute', width: size, height: round ? size : size * 0.5, borderRadius: round ? size : 2, backgroundColor: color }, style]} />;
}
