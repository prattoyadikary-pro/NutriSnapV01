import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** Pill toggle (e.g. cm / ft-in) with a highlight that slides to the chosen option. */
export function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>) {
  const { colors, radius, spacing } = useTheme();
  const { reduced } = useMotion();
  const [widths, setWidths] = useState<number[]>([]);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const ready = widths.length === options.length && widths.every((w) => w > 0);

  const x = useSharedValue(0);
  const w = useSharedValue(0);
  useEffect(() => {
    if (!ready) return;
    const left = widths.slice(0, index).reduce((a, b) => a + b, 0);
    x.value = reduced ? left : withSpring(left, Springs.snappy);
    w.value = reduced ? widths[index] : withSpring(widths[index], Springs.snappy);
  }, [index, ready, widths, reduced, x, w]);
  const pill = useAnimatedStyle(() => ({ width: w.value, transform: [{ translateX: x.value }] }));

  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, padding: 4, alignSelf: 'flex-start' }}>
      {ready ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: radius.pill, backgroundColor: colors.primary }, pill]}
        />
      ) : null}
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onLayout={(e) => {
              const width = e.nativeEvent.layout.width;
              setWidths((prev) => {
                if (prev[i] === width) return prev;
                const next = [...prev];
                next[i] = width;
                return next;
              });
            }}
            onPress={() => {
              if (!active) haptic('selection');
              onChange(o.value);
            }}
            style={{
              paddingVertical: spacing.xs,
              paddingHorizontal: spacing.md,
              borderRadius: radius.pill,
              // Until measured, show the plain highlight so it never looks unselected.
              backgroundColor: !ready && active ? colors.primary : 'transparent',
            }}>
            <ThemedText variant="bodyStrong" style={{ color: active ? colors.onPrimary : colors.textMuted }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
