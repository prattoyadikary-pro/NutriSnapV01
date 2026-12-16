import { useMemo } from 'react';
import { View } from 'react-native';

import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { SettingsButton } from '@/components/SettingsButton';
import { ThemedText } from '@/components/ThemedText';
import type { ThemeColors } from '@/constants/Colors';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

export default function TodayScreen() {
  const { colors, spacing, radius } = useTheme();
  const { profile } = useProfile();
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);

  // Nothing is logged yet, so everything eaten is 0 for now.
  const eaten = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const macros: { label: string; eaten: number; target?: number; color: keyof ThemeColors }[] = [
    { label: 'Protein', eaten: eaten.protein, target: targets?.proteinG, color: 'protein' },
    { label: 'Carbs', eaten: eaten.carbs, target: targets?.carbsG, color: 'carbs' },
    { label: 'Fat', eaten: eaten.fat, target: targets?.fatG, color: 'fat' },
  ];
  const progress = targets ? Math.min(1, eaten.calories / targets.calories) : 0;

  return (
    <Screen
      title={profile ? `Hi, ${profile.name}` : 'Today'}
      subtitle="Here's your day: meals and goals at a glance."
      action={<SettingsButton />}>
      <Card>
        <ThemedText variant="label" color="textSubtle">
          Calories
        </ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs }}>
          <ThemedText variant="display">{eaten.calories.toLocaleString('en-US')}</ThemedText>
          {targets ? (
            <ThemedText color="textMuted">/ {targets.calories.toLocaleString('en-US')} kcal</ThemedText>
          ) : null}
        </View>
        <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
          <View
            style={{
              width: `${Math.max(progress * 100, 3)}%`,
              height: '100%',
              borderRadius: radius.pill,
              backgroundColor: colors.primary,
            }}
          />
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
              <ThemedText variant="subheading">
                {m.eaten}
                {m.target !== undefined ? ` / ${m.target}` : ''} g
              </ThemedText>
            </View>
          ))}
        </View>
      </Card>

      {targets ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Card style={{ flex: 1, padding: spacing.md, gap: 2 }}>
            <ThemedText variant="caption" color="textMuted">
              Fibre
            </ThemedText>
            <ThemedText variant="subheading">0 / {targets.fibreG} g</ThemedText>
          </Card>
          <Card style={{ flex: 1, padding: spacing.md, gap: 2 }}>
            <ThemedText variant="caption" color="textMuted">
              Water
            </ThemedText>
            <ThemedText variant="subheading">0 / {(targets.waterMl / 1000).toFixed(1)} L</ThemedText>
          </Card>
        </View>
      ) : null}

      <Card tone="tinted">
        <ThemedText variant="subheading">No meals logged yet</ThemedText>
        <ThemedText color="textMuted">Snap a photo of your next meal from the Scan tab to get started.</ThemedText>
      </Card>
    </Screen>
  );
}
