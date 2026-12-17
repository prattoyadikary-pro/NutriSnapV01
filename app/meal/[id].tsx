import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { FoodItemCard } from '@/components/scan/FoodItemCard';
import { ThemedText } from '@/components/ThemedText';
import { mealPhotoTag } from '@/components/today/MealGroups';
import { Durations, EASE_OUT } from '@/constants/motion';
import { useMealPhotoUrls } from '@/lib/mealPhotos';
import { useMotion } from '@/lib/useMotion';
import { useFoodLog } from '@/lib/foodLog';
import type { LoggedMeal } from '@/lib/mealRows';
import { onFoodPicked } from '@/lib/foodPick';
import { MEAL_TYPE_LABELS, sumItems, type MealItem, type MealType } from '@/lib/meals';
import { useTheme } from '@/lib/useTheme';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

type Row = { key: number; item: MealItem };

/** Edit a logged meal: meal type, foods and amounts. */
export default function EditMealScreen() {
  const { colors, spacing } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { meals, loading } = useFoodLog();
  const meal = meals.find((m) => m.id === id);

  if (!meal && loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator accessibilityLabel="Loading" />
      </View>
    );
  }
  if (!meal) {
    return (
      <View style={{ flex: 1, padding: spacing.lg, gap: spacing.md, justifyContent: 'center', backgroundColor: colors.background }}>
        <ThemedText style={{ textAlign: 'center' }}>This meal isn’t available any more.</ThemedText>
        <Button title="Back" onPress={() => router.back()} />
      </View>
    );
  }
  return <MealEditor key={meal.id} meal={meal} />;
}

function MealEditor({ meal }: { meal: LoggedMeal }) {
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const photos = useMealPhotoUrls(meal.photoPath ? [meal.photoPath] : []);
  const photoUrl = meal.photoPath ? photos[meal.photoPath] : undefined;
  const id = meal.id;
  const { updateMeal, removeMeal } = useFoodLog();

  const nextKey = useRef(meal.items.length);
  const [rows, setRows] = useState<Row[]>(() => meal.items.map((item, key) => ({ key, item })));
  const [mealType, setMealType] = useState<MealType>(meal.mealType);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      onFoodPicked((item) => {
        setRows((r) => [...r, { key: nextKey.current++, item }]);
      }),
    [],
  );

  const items = rows.map((r) => r.item).filter((i) => i.grams > 0);
  const totals = sumItems(items);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await updateMeal(id, mealType, items);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your changes.");
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert('Delete this meal?', 'This removes the meal and its photo.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeMeal(id);
            router.back();
          } catch (e) {
            Alert.alert('Not deleted', e instanceof Error ? e.message : 'Please try again.');
          }
        },
      },
    ]);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.md + 4, gap: spacing.md, paddingBottom: spacing.xl }}>
        {photoUrl ? (
          // Same tag as the Today thumbnail: grows from it where shared transitions are on (see docs/design-system.md);
          // otherwise it zooms in gently.
          <Animated.View
            sharedTransitionTag={mealPhotoTag(meal.id)}
            entering={reduced ? FadeIn : FadeIn.duration(Durations.normal).easing(EASE_OUT)}
            style={{ height: 200, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceMuted }}>
            <Image
              source={{ uri: photoUrl, cacheKey: meal.photoPath }}
              cachePolicy="memory-disk"
              contentFit="cover"
              style={{ width: '100%', height: '100%' }}
              accessibilityLabel="Photo of this meal"
            />
          </Animated.View>
        ) : null}
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
          {MEAL_TYPES.map((t) => (
            <Chip
              key={t}
              role="radio"
              label={MEAL_TYPE_LABELS[t]}
              selected={mealType === t}
              onPress={() => setMealType(t)}
              style={{ flex: 1, alignItems: 'center' }}
            />
          ))}
        </View>

        {rows.map((row) => (
          <FoodItemCard
            key={row.key}
            item={row.item}
            onChange={(item) => setRows((r) => r.map((x) => (x.key === row.key ? { ...x, item } : x)))}
            onRemove={() => setRows((r) => r.filter((x) => x.key !== row.key))}
          />
        ))}
        {rows.length === 0 ? (
          <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
            No foods left. Add one, or delete the meal.
          </ThemedText>
        ) : null}

        <Button
          title="Add a food"
          icon="add"
          variant="secondary"
          onPress={() => router.push({ pathname: '/food/search', params: { mode: 'pick', returnTo: `/meal/${id}` } })}
        />
        <Button title="Delete meal" icon="trash-outline" variant="secondary" onPress={confirmDelete} disabled={saving} />
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, padding: spacing.md, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <ThemedText variant="label" color="textMuted">
            Total
          </ThemedText>
          <ThemedText variant="heading">{totals.calories.toLocaleString('en-US')} kcal</ThemedText>
        </View>
        <ThemedText variant="caption" color="textMuted" style={{ textAlign: 'right' }}>
          Protein {totals.proteinG} g · Carbs {totals.carbsG} g · Fat {totals.fatG} g
        </ThemedText>
        {error ? (
          <ThemedText variant="caption" color="danger">
            {error}
          </ThemedText>
        ) : null}
        <Button title={saving ? 'Saving…' : 'Save changes'} icon="checkmark" disabled={saving || items.length === 0} onPress={save} />
      </View>
    </KeyboardAvoidingView>
  );
}
