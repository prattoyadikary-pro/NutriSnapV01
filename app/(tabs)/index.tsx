import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { SettingsButton } from '@/components/SettingsButton';
import { ThemedText } from '@/components/ThemedText';
import type { ThemeColors } from '@/constants/Colors';
import { useDayLog, useFoodLog, type LoggedMeal } from '@/lib/foodLog';
import { MEAL_TYPE_LABELS, sumItems } from '@/lib/meals';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

export default function TodayScreen() {
  const { colors, spacing, radius } = useTheme();
  const { profile } = useProfile();
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);
  const { meals, totals: eaten } = useDayLog();
  const { loading: mealsLoading, error: mealsError, refresh } = useFoodLog();

  const macros: { label: string; eaten: number; target?: number; color: keyof ThemeColors }[] = [
    { label: 'Protein', eaten: eaten.proteinG, target: targets?.proteinG, color: 'protein' },
    { label: 'Carbs', eaten: eaten.carbsG, target: targets?.carbsG, color: 'carbs' },
    { label: 'Fat', eaten: eaten.fatG, target: targets?.fatG, color: 'fat' },
  ];
  const progress = targets ? Math.min(1, eaten.calories / targets.calories) : 0;
  const remaining = targets ? targets.calories - eaten.calories : 0;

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
              backgroundColor: remaining < 0 ? colors.warning : colors.primary,
            }}
          />
        </View>
        {targets && eaten.calories > 0 ? (
          <ThemedText variant="caption" color="textMuted">
            {remaining >= 0
              ? `${remaining.toLocaleString('en-US')} kcal left today`
              : `${(-remaining).toLocaleString('en-US')} kcal over today's target`}
          </ThemedText>
        ) : null}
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
            <ThemedText variant="subheading">
              {eaten.fibreG} / {targets.fibreG} g
            </ThemedText>
          </Card>
          <Card style={{ flex: 1, padding: spacing.md, gap: 2 }}>
            <ThemedText variant="caption" color="textMuted">
              Water goal
            </ThemedText>
            <ThemedText variant="subheading">{(targets.waterMl / 1000).toFixed(1)} L</ThemedText>
          </Card>
        </View>
      ) : null}

      {mealsError ? (
        <Card style={{ gap: spacing.xs }}>
          <ThemedText color="danger">{mealsError}</ThemedText>
          <Button title="Try again" variant="secondary" icon="refresh" onPress={refresh} />
        </Card>
      ) : null}

      {mealsLoading && meals.length === 0 ? (
        <ActivityIndicator style={{ marginVertical: spacing.lg }} />
      ) : meals.length === 0 && !mealsError ? (
        <Card tone="tinted">
          <ThemedText variant="subheading">No meals logged yet</ThemedText>
          <ThemedText color="textMuted">Snap a photo of your next meal, or search for a food.</ThemedText>
          <Button title="Scan a meal" icon="camera-outline" onPress={() => router.navigate('/scan')} />
          <Button title="Search food" icon="search" variant="secondary" onPress={() => router.push('/food/search')} />
        </Card>
      ) : meals.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <ThemedText variant="heading">Today’s meals</ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add food"
              hitSlop={8}
              onPress={() => router.push('/food/search')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="add-circle" size={22} color={colors.primary} />
              <ThemedText variant="bodyStrong" style={{ color: colors.primary }}>
                Add food
              </ThemedText>
            </Pressable>
          </View>
          {meals.map((meal) => (
            <MealCard key={meal.id} meal={meal} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

function MealCard({ meal }: { meal: LoggedMeal }) {
  const { colors, spacing } = useTheme();
  const { removeMeal } = useFoodLog();
  const totals = sumItems(meal.items);
  const time = new Date(meal.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  function confirmRemove() {
    Alert.alert('Remove this meal?', `${MEAL_TYPE_LABELS[meal.mealType]} at ${time}, ${totals.calories} kcal`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          removeMeal(meal.id).catch((e: unknown) =>
            Alert.alert('Not removed', e instanceof Error ? e.message : 'Please try again.'),
          ),
      },
    ]);
  }

  return (
    <Card style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <ThemedText variant="bodyStrong">{MEAL_TYPE_LABELS[meal.mealType]}</ThemedText>
          <ThemedText variant="caption" color="textSubtle">
            {time}
          </ThemedText>
        </View>
        <ThemedText variant="bodyStrong">{totals.calories} kcal</ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel="Remove meal" hitSlop={10} onPress={confirmRemove}>
          <Ionicons name="trash-outline" size={20} color={colors.textSubtle} />
        </Pressable>
      </View>
      <ThemedText color="textMuted" numberOfLines={2}>
        {meal.items.map((i) => i.name).join(', ')}
      </ThemedText>
    </Card>
  );
}
