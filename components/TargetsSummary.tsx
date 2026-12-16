import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import type { ThemeColors } from '@/constants/Colors';
import { calculateTargets, explainTargets, type NutritionInput } from '@/lib/nutrition';
import { useTheme } from '@/lib/useTheme';

type Props = {
  input: NutritionInput;
  /** Show the "how we worked this out" text open by default. */
  explanationOpen?: boolean;
  /** Onboarding reveal: numbers count up and cards appear one after another. */
  celebrate?: boolean;
};

const fmt = (n: number) => n.toLocaleString('en-US');

/** Daily calorie, macro, fibre and water targets with an explanation and disclaimer. */
export function TargetsSummary({ input, explanationOpen = false, celebrate = false }: Props) {
  const { colors, spacing, radius } = useTheme();
  const t = calculateTargets(input);
  const [open, setOpen] = useState(explanationOpen);

  const macros: { label: string; grams: number; kcalPerG: number; color: keyof ThemeColors }[] = [
    { label: 'Protein', grams: t.proteinG, kcalPerG: 4, color: 'protein' },
    { label: 'Carbs', grams: t.carbsG, kcalPerG: 4, color: 'carbs' },
    { label: 'Fat', grams: t.fatG, kcalPerG: 9, color: 'fat' },
  ];

  return (
    <View style={{ gap: spacing.md }}>
      {/* Calories */}
      <Card tone="tinted" index={1} animate={celebrate} style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
        <ThemedText variant="label" color="textMuted">
          Calories
        </ThemedText>
        {celebrate ? (
          <AnimatedNumber value={t.calories} variant="display" duration={1400} accessibilityLabel={`${fmt(t.calories)} calories a day`} />
        ) : (
          <ThemedText variant="display" accessibilityLabel={`${fmt(t.calories)} calories a day`}>
            {fmt(t.calories)}
          </ThemedText>
        )}
        <ThemedText color="textMuted">kcal a day</ThemedText>
      </Card>

      {/* Macros */}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {macros.map((m, i) => (
          <Card key={m.label} index={i + 2} animate={celebrate} style={{ flex: 1, padding: spacing.md, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors[m.color] }} />
              <ThemedText variant="caption" color="textMuted">
                {m.label}
              </ThemedText>
            </View>
            {celebrate ? (
              <AnimatedNumber value={m.grams} suffix=" g" variant="heading" duration={1200} />
            ) : (
              <ThemedText variant="heading">{m.grams} g</ThemedText>
            )}
            <ThemedText variant="caption" color="textSubtle">
              {Math.round(((m.grams * m.kcalPerG) / t.calories) * 100)}% of kcal
            </ThemedText>
          </Card>
        ))}
      </View>

      {/* Fibre and water */}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Card index={5} animate={celebrate} style={{ flex: 1, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="leaf" size={22} color={colors.primary} />
          <View>
            <ThemedText variant="caption" color="textMuted">
              Fibre
            </ThemedText>
            <ThemedText variant="subheading">{t.fibreG} g</ThemedText>
          </View>
        </Card>
        <Card index={5} animate={celebrate} style={{ flex: 1, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="water" size={22} color={colors.protein} />
          <View>
            <ThemedText variant="caption" color="textMuted">
              Water
            </ThemedText>
            <ThemedText variant="subheading">{(t.waterMl / 1000).toFixed(1)} L</ThemedText>
          </View>
        </Card>
      </View>

      {/* Teen note stands out on its own */}
      {t.notes.includes('teen-maintenance') ? (
        <Card tone="flat" animate={celebrate} index={6} style={{ borderColor: colors.warning, flexDirection: 'row', gap: spacing.sm }}>
          <Ionicons name="people-outline" size={22} color={colors.warning} />
          <ThemedText color="textMuted" style={{ flex: 1 }}>
            Because you’re under 18, these targets are set to maintain your weight while you grow.
          </ThemedText>
        </Card>
      ) : null}

      {/* Explanation */}
      <Card tone="flat" animate={celebrate} index={6} style={{ gap: spacing.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((o) => !o)}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <ThemedText variant="bodyStrong">How we worked this out</ThemedText>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
        </Pressable>
        {open
          ? explainTargets(input, t).map((line, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: spacing.xs }}>
                <ThemedText color="primary">•</ThemedText>
                <ThemedText color="textMuted" style={{ flex: 1 }}>
                  {line}
                </ThemedText>
              </View>
            ))
          : null}
      </Card>

      {/* Disclaimer */}
      <View
        style={{
          flexDirection: 'row',
          gap: spacing.xs,
          padding: spacing.sm,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceMuted,
        }}>
        <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} style={{ marginTop: 1 }} />
        <ThemedText variant="caption" color="textMuted" style={{ flex: 1 }}>
          These are estimates to get you started, not medical advice. Please talk to a doctor or dietitian
          before making big changes, especially if you are pregnant, have a health condition, or are under 18.
        </ThemedText>
      </View>
    </View>
  );
}
