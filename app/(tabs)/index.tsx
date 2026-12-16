import { View } from 'react-native';

import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import type { ThemeColors } from '@/constants/Colors';
import { useTheme } from '@/lib/useTheme';

const macros: { label: string; grams: number; color: keyof ThemeColors }[] = [
  { label: 'Protein', grams: 0, color: 'protein' },
  { label: 'Carbs', grams: 0, color: 'carbs' },
  { label: 'Fat', grams: 0, color: 'fat' },
];

export default function TodayScreen() {
  const { colors, spacing, radius } = useTheme();

  return (
    <Screen title="Today" subtitle="Your meals and goals at a glance.">
      <Card>
        <ThemedText variant="label" color="textSubtle">
          Calories
        </ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs }}>
          <ThemedText variant="display">0</ThemedText>
          <ThemedText color="textMuted">/ 2,000 kcal</ThemedText>
        </View>
        <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted }}>
          <View style={{ width: '4%', height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs }}>
          {macros.map((m) => (
            <View key={m.label} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors[m.color] }} />
                <ThemedText variant="caption" color="textMuted">
                  {m.label}
                </ThemedText>
              </View>
              <ThemedText variant="subheading">{m.grams} g</ThemedText>
            </View>
          ))}
        </View>
      </Card>

      <Card tone="tinted">
        <ThemedText variant="subheading">No meals logged yet</ThemedText>
        <ThemedText color="textMuted">Snap a photo of your next meal from the Scan tab to get started.</ThemedText>
      </Card>
    </Screen>
  );
}
