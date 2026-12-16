import { View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import type { ThemeColors } from '@/constants/Colors';
import { useTheme } from '@/lib/useTheme';

export type NutrientBar = { label: string; eaten: number; target: number; color: keyof ThemeColors };

/** Thin progress bars for protein, carbs, fat and fibre. */
export function NutrientBars({ bars }: { bars: NutrientBar[] }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View style={{ gap: spacing.sm, alignSelf: 'stretch' }}>
      {bars.map((b) => {
        const share = b.target > 0 ? b.eaten / b.target : 0;
        return (
          <View
            key={b.label}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${b.label}: ${Math.round(b.eaten)} of ${b.target} grams`}
            style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ThemedText variant="caption" color="textMuted">
                {b.label}
              </ThemedText>
              <ThemedText variant="caption">
                {Math.round(b.eaten)} / {b.target} g
              </ThemedText>
            </View>
            <View style={{ height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
              <View
                style={{
                  width: `${Math.min(share, 1) * 100}%`,
                  height: '100%',
                  borderRadius: radius.pill,
                  backgroundColor: colors[b.color],
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}
