import { BlurMask, Canvas, Circle, Group } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { cancelAnimation, Easing, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';

import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/** One full loop of the background, in ms. Slow on purpose: it should feel alive, not busy. */
const LOOP_MS = 24000;
const TAU = Math.PI * 2;

type Size = { width: number; height: number };

/**
 * The app's moving background (every tab screen and the Coach chat): three soft, blurred colour blobs drifting in a seamless loop and a few
 * small bubbles rising. Purely decorative (hidden from screen readers, never takes touches). Stays still
 * with "Reduce Motion" on, and pauses while its screen isn't on screen to save battery.
 */
export function AnimatedBackdrop() {
  const { colors, isDark } = useTheme();
  const { reduced } = useMotion();
  const focused = useIsFocused();
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const t = useSharedValue(0.12);

  useEffect(() => {
    if (reduced || !focused) {
      cancelAnimation(t);
      return;
    }
    // Continue from where it paused, so coming back to the tab doesn't jump.
    const start = t.value % 1;
    t.value = start;
    t.value = withRepeat(withTiming(start + 1, { duration: LOOP_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(t);
  }, [reduced, focused, t]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.width || height !== size.height) setSize({ width, height });
  };

  const blobOpacity = isDark ? 0.28 : 0.2;
  const { width: w, height: h } = size;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      style={StyleSheet.absoluteFill}>
      {w > 0 && h > 0 ? (
        <Canvas style={StyleSheet.absoluteFill}>
          <Group opacity={blobOpacity}>
            <Blob t={t} w={w} h={h} color={colors.primary} x={0.2} y={0.25} rx={0.22} ry={0.12} speed={1} phase={0} r={0.42} />
            <Blob t={t} w={w} h={h} color={colors.accent} x={0.85} y={0.55} rx={0.18} ry={0.16} speed={-1} phase={0.3} r={0.36} />
            <Blob t={t} w={w} h={h} color={colors.primary} x={0.4} y={0.9} rx={0.25} ry={0.08} speed={2} phase={0.6} r={0.34} />
          </Group>
          {BUBBLES.map((b, i) => (
            <Bubble key={i} t={t} w={w} h={h} color={i % 2 ? colors.accent : colors.primary} opacity={isDark ? 0.35 : 0.25} {...b} />
          ))}
        </Canvas>
      ) : null}
    </View>
  );
}

type BlobProps = {
  t: SharedValue<number>;
  w: number;
  h: number;
  color: string;
  /** Centre, as a fraction of the width/height. */
  x: number;
  y: number;
  /** How far it drifts, as a fraction of the width/height. */
  rx: number;
  ry: number;
  /** Whole loops per cycle (an integer keeps the loop seamless; negative turns the other way). */
  speed: number;
  phase: number;
  /** Radius as a fraction of the width. */
  r: number;
};

function Blob({ t, w, h, color, x, y, rx, ry, speed, phase, r }: BlobProps) {
  const angle = useDerivedValue(() => (t.value * speed + phase) * TAU);
  const cx = useDerivedValue(() => w * (x + rx * Math.cos(angle.value)));
  const cy = useDerivedValue(() => h * (y + ry * Math.sin(angle.value * 2) * 0.5 + ry * Math.sin(angle.value) * 0.5));
  // Breathes a little: 92–108% of its size.
  const radius = useDerivedValue(() => w * r * (1 + 0.08 * Math.sin(angle.value * 3)));
  return (
    <Circle cx={cx} cy={cy} r={radius} color={color}>
      <BlurMask blur={Math.round(w * 0.16)} style="normal" />
    </Circle>
  );
}

/** Small bubbles: start x (fraction), size (px), loops per cycle, phase. */
const BUBBLES = [
  { x: 0.12, size: 5, speed: 2, phase: 0.0 },
  { x: 0.3, size: 3, speed: 3, phase: 0.45 },
  { x: 0.52, size: 6, speed: 2, phase: 0.7 },
  { x: 0.7, size: 4, speed: 3, phase: 0.15 },
  { x: 0.88, size: 5, speed: 2, phase: 0.35 },
  { x: 0.42, size: 3, speed: 4, phase: 0.85 },
];

type BubbleProps = { t: SharedValue<number>; w: number; h: number; color: string; opacity: number; x: number; size: number; speed: number; phase: number };

function Bubble({ t, w, h, color, opacity, x, size, speed, phase }: BubbleProps) {
  // 0 → 1 as the bubble rises from below the bottom edge to above the top, then starts again.
  const p = useDerivedValue(() => (t.value * speed + phase) % 1);
  const cy = useDerivedValue(() => h + 20 - p.value * (h + 40));
  const cx = useDerivedValue(() => w * x + Math.sin(p.value * TAU * 2) * 14);
  // Fade in at the bottom and out near the top.
  const o = useDerivedValue(() => opacity * Math.min(1, p.value * 6) * Math.min(1, (1 - p.value) * 3));
  return <Circle cx={cx} cy={cy} r={size} color={color} opacity={o} />;
}
