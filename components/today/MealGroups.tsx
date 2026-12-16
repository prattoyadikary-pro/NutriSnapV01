import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Image, Pressable, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import type { LoggedMeal } from '@/lib/mealRows';
import { MEAL_TYPE_LABELS, sumItems, type MealType } from '@/lib/meals';
import { useMealPhotoUrls } from '@/lib/mealPhotos';
import { useTheme } from '@/lib/useTheme';

const ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

type Props = {
  meals: LoggedMeal[];
  onRemove: (meal: LoggedMeal) => Promise<void>;
  /** "+ Add" next to a meal type. */
  onAdd: (mealType: MealType) => void;
};

/** The day's meals grouped by breakfast, lunch, dinner and snack. Tap to edit, swipe left to delete. */
export function MealGroups({ meals, onRemove, onAdd }: Props) {
  const { spacing } = useTheme();
  const photos = useMealPhotoUrls(meals.map((m) => m.photoPath).filter((p): p is string => !!p));

  return (
    <View style={{ gap: spacing.md }}>
      {ORDER.map((type) => {
        const group = meals.filter((m) => m.mealType === type);
        const kcal = sumItems(group.flatMap((m) => m.items)).calories;
        return (
          <View key={type} style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <ThemedText variant="subheading">
                {MEAL_TYPE_LABELS[type]}
                {group.length ? <ThemedText color="textMuted">{`  ${kcal.toLocaleString('en-US')} kcal`}</ThemedText> : null}
              </ThemedText>
              <AddButton label={`Add food to ${MEAL_TYPE_LABELS[type].toLowerCase()}`} onPress={() => onAdd(type)} />
            </View>
            {group.length === 0 ? (
              <ThemedText variant="caption" color="textSubtle">
                Nothing logged
              </ThemedText>
            ) : (
              group.map((meal) => (
                <MealRow key={meal.id} meal={meal} photoUrl={meal.photoPath ? photos[meal.photoPath] : undefined} onRemove={onRemove} />
              ))
            )}
          </View>
        );
      })}
      <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
        Tap a meal to edit it. Swipe left to delete.
      </ThemedText>
    </View>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress}>
      <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
    </Pressable>
  );
}

function MealRow({
  meal,
  photoUrl,
  onRemove,
}: {
  meal: LoggedMeal;
  photoUrl?: string;
  onRemove: (meal: LoggedMeal) => Promise<void>;
}) {
  const { colors, spacing, radius } = useTheme();
  const totals = sumItems(meal.items);
  const time = new Date(meal.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const names = meal.items.map((i) => i.name).join(', ');

  function confirmRemove(close?: () => void) {
    Alert.alert('Delete this meal?', `${MEAL_TYPE_LABELS[meal.mealType]} at ${time}, ${totals.calories} kcal`, [
      { text: 'Cancel', style: 'cancel', onPress: close },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          onRemove(meal).catch((e: unknown) => {
            close?.();
            Alert.alert('Not deleted', e instanceof Error ? e.message : 'Please try again.');
          }),
      },
    ]);
  }

  return (
    <Swipeable
      friction={2}
      rightThreshold={60}
      overshootRight={false}
      renderRightActions={(_progress, _translation, methods) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete meal"
          onPress={() => confirmRemove(methods.close)}
          style={{
            width: 88,
            marginLeft: spacing.xs,
            borderRadius: radius.lg,
            backgroundColor: colors.danger,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
          }}>
          <Ionicons name="trash-outline" size={22} color={colors.onPrimary} />
          <ThemedText variant="caption" style={{ color: colors.onPrimary, fontWeight: '600' }}>
            Delete
          </ThemedText>
        </Pressable>
      )}
>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${MEAL_TYPE_LABELS[meal.mealType]} at ${time}: ${names}, ${totals.calories} kcal. Tap to edit.`}
        accessibilityActions={[{ name: 'delete', label: 'Delete meal' }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && confirmRemove()}
        onPress={() => router.push({ pathname: '/meal/[id]', params: { id: meal.id } })}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm }}>
          {photoUrl ? (
            <Image source={{ uri: photoUrl }} style={{ width: 52, height: 52, borderRadius: radius.sm }} accessibilityIgnoresInvertColors />
          ) : (
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: radius.sm,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Ionicons name={meal.photoPath ? 'image-outline' : 'restaurant-outline'} size={22} color={colors.textSubtle} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong" numberOfLines={1}>
              {names}
            </ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {time} · P {Math.round(totals.proteinG)} g · C {Math.round(totals.carbsG)} g · F {Math.round(totals.fatG)} g
            </ThemedText>
          </View>
          <ThemedText variant="bodyStrong">{totals.calories}</ThemedText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Card>
      </Pressable>
    </Swipeable>
  );
}
