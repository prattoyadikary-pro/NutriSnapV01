import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Alert, Pressable, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeOut, interpolate, LinearTransition, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable, haptic } from '@/components/ui/AnimatedPressable';
import { Illustration } from '@/components/ui/Illustration';
import { useToast } from '@/components/ui/Toast';
import { Durations, EASE_IN_OUT } from '@/constants/motion';
import type { LoggedMeal } from '@/lib/mealRows';
import { sumItems, type MealType } from '@/lib/meals';
import { useMealPhotoUrls } from '@/lib/mealPhotos';
import { MEAL_KEYS, useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

const ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const ACTION_WIDTH = 92;

/** Tag shared by the meal thumbnail and the photo on the meal screen (shared element transition). */
export const mealPhotoTag = (id: string) => `meal-photo-${id}`;

type Props = {
  meals: LoggedMeal[];
  onRemove: (meal: LoggedMeal) => Promise<void>;
  /** "+ Add" next to a meal type. */
  onAdd: (mealType: MealType) => void;
  /** Today (empty state offers a scan) or a past day. */
  isToday?: boolean;
  /** Where these cards sit in the screen's stagger order. */
  startIndex?: number;
};

/** The day's meals grouped by breakfast, lunch, dinner and snack. Tap to edit, swipe left to delete. */
export function MealGroups({ meals, onRemove, onAdd, isToday = true, startIndex = 0 }: Props) {
  const { spacing } = useTheme();
  const { t } = useI18n();
  const photos = useMealPhotoUrls(meals.map((m) => m.photoPath).filter((p): p is string => !!p));

  if (meals.length === 0) {
    return (
      <Card index={startIndex} style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
        <Illustration name="empty" size={150} />
        <ThemedText variant="subheading" style={{ textAlign: 'center' }}>
          {isToday ? t('meals.emptyTitle') : t('meals.emptyPast')}
        </ThemedText>
        {isToday ? (
          <>
            <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
              {t('meals.emptyHint')}
            </ThemedText>
            <Button title={t('today.scanMeal')} icon="camera" onPress={() => router.navigate('/scan')} style={{ alignSelf: 'stretch' }} />
          </>
        ) : null}
        <Button title={t('today.searchFood')} icon="search" variant="ghost" onPress={() => onAdd('snack')} />
      </Card>
    );
  }

  let n = startIndex;
  return (
    <View style={{ gap: spacing.md }}>
      {ORDER.map((type) => {
        const group = meals.filter((m) => m.mealType === type);
        const kcal = sumItems(group.flatMap((m) => m.items)).calories;
        return (
          <Animated.View key={type} layout={LinearTransition.duration(Durations.normal).easing(EASE_IN_OUT)} style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <ThemedText variant="subheading" accessibilityRole="header">
                {t(MEAL_KEYS[type])}
                {group.length ? <ThemedText color="textMuted">{`  ${kcal.toLocaleString('en-US')} kcal`}</ThemedText> : null}
              </ThemedText>
              <AddButton label={t('meals.addTo', { meal: t(MEAL_KEYS[type]) })} onPress={() => onAdd(type)} />
            </View>
            {group.length === 0 ? (
              <ThemedText variant="caption" color="textSubtle">
                {t('meals.nothing')}
              </ThemedText>
            ) : (
              group.map((meal) => (
                <MealRow
                  key={meal.id}
                  index={n++}
                  meal={meal}
                  photoUrl={meal.photoPath ? photos[meal.photoPath] : undefined}
                  onRemove={onRemove}
                />
              ))
            )}
          </Animated.View>
        );
      })}
      <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
        {t('meals.hint')}
      </ThemedText>
    </View>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress} pressScale={0.85} haptic="selection">
      <Ionicons name="add-circle" size={28} color={colors.primary} />
    </AnimatedPressable>
  );
}

/** Red delete action behind a row: the bin grows and the label fades in as you swipe. */
function DeleteAction({ progress, onPress }: { progress: SharedValue<number>; onPress: () => void }) {
  const { colors, spacing, radius } = useTheme();
  const { t } = useI18n();
  const { reduced } = useMotion();
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduced ? 1 : interpolate(progress.value, [0, 1], [0.5, 1.1], 'clamp') }],
    opacity: interpolate(progress.value, [0, 0.4, 1], [0, 0.6, 1], 'clamp'),
  }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('meals.deleteA11y')}
      onPress={onPress}
      style={{
        width: ACTION_WIDTH,
        marginLeft: spacing.xs,
        borderRadius: radius.lg,
        backgroundColor: colors.danger,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Animated.View style={[{ alignItems: 'center', gap: 2 }, iconStyle]}>
        <Ionicons name="trash" size={24} color={colors.onPrimary} />
        <ThemedText variant="caption" style={{ color: colors.onPrimary }}>
          {t('common.delete')}
        </ThemedText>
      </Animated.View>
    </Pressable>
  );
}

function MealRow({
  meal,
  index,
  photoUrl,
  onRemove,
}: {
  meal: LoggedMeal;
  index: number;
  photoUrl?: string;
  onRemove: (meal: LoggedMeal) => Promise<void>;
}) {
  const { colors, spacing, radius } = useTheme();
  const { t } = useI18n();
  const toast = useToast();
  const mealName = t(MEAL_KEYS[meal.mealType]);
  const totals = sumItems(meal.items);
  const time = new Date(meal.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const names = meal.items.map((i) => i.name).join(', ');

  function confirmRemove(close?: () => void) {
    Alert.alert(t('meals.deleteTitle'), `${mealName}, ${time}, ${totals.calories} kcal`, [
      { text: t('common.cancel'), style: 'cancel', onPress: close },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          onRemove(meal)
            .then(() => toast.show(t('meals.deleted'), 'info'))
            .catch((e: unknown) => {
              close?.();
              Alert.alert(t('meals.notDeleted'), e instanceof Error ? e.message : 'Please try again.');
            }),
      },
    ]);
  }

  return (
    // When deleted, the row fades out and the rows below glide up into its place.
    <Animated.View exiting={FadeOut.duration(200)} layout={LinearTransition.duration(Durations.normal).easing(EASE_IN_OUT)}>
      <Swipeable
        friction={1.6}
        rightThreshold={ACTION_WIDTH / 2}
        overshootRight={false}
        // Snap open with a firm tap of feedback.
        onSwipeableWillOpen={() => haptic('medium')}
        renderRightActions={(progress, _translation, methods) => (
          <DeleteAction progress={progress} onPress={() => confirmRemove(methods.close)} />
        )}
        animationOptions={{ damping: 18, stiffness: 260, mass: 0.7 }}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={t('meals.rowA11y', { meal: mealName, time, names, kcal: totals.calories })}
          accessibilityActions={[{ name: 'delete', label: t('meals.deleteA11y') }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && confirmRemove()}
          haptic="none"
          onPress={() => router.push({ pathname: '/meal/[id]', params: { id: meal.id } })}>
          <Card index={index} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm }}>
            {photoUrl ? (
              <Animated.View sharedTransitionTag={mealPhotoTag(meal.id)} style={{ width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' }}>
                <Image
                  // Signed links change every hour; caching by photo path keeps the thumbnail on disk.
                  source={{ uri: photoUrl, cacheKey: meal.photoPath }}
                  cachePolicy="memory-disk"
                  transition={150}
                  style={{ width: 56, height: 56 }}
                  accessibilityIgnoresInvertColors
                />
              </Animated.View>
            ) : (
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: radius.md,
                  backgroundColor: colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Ionicons name={meal.photoPath ? 'image-outline' : 'restaurant'} size={22} color={colors.primary} />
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
            <View style={{ alignItems: 'flex-end' }}>
              <ThemedText variant="bodyStrong">{totals.calories}</ThemedText>
              <ThemedText variant="caption" color="textSubtle">
                kcal
              </ThemedText>
            </View>
          </Card>
        </AnimatedPressable>
      </Swipeable>
    </Animated.View>
  );
}
