import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { mealTotals, type PlanMeal } from '@/lib/plans';
import { MEAL_KEYS, useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = {
  meal: PlanMeal;
  index: number;
  busy: boolean;
  swapDisabled: boolean;
  onSwap: () => void;
  onLog: () => void;
};

const HALF_FLIP_MS = 220;

/**
 * One meal in the plan. When it's swapped for a new meal, the card flips over
 * (turns edge-on, changes, turns back). With Reduce Motion it cross-fades instead.
 */
export function PlanMealCard({ meal, index, busy, swapDisabled, onSwap, onLog }: Props) {
  const { colors, spacing } = useTheme();
  const { t } = useI18n();
  const { reduced } = useMotion();

  // What's on the card right now: changes at the midpoint of the flip.
  const [shown, setShown] = useState(meal);
  const turn = useSharedValue(0); // 0 = facing, 1 = edge-on
  const previous = useRef(meal);

  useEffect(() => {
    if (previous.current === meal) return;
    const sameMeal = previous.current.name === meal.name && previous.current.type === meal.type;
    previous.current = meal;
    if (sameMeal) {
      setShown(meal);
      return;
    }
    const reveal = () => {
      setShown(meal);
      haptic('success');
    };
    turn.value = withSequence(
      withTiming(1, { duration: reduced ? 120 : HALF_FLIP_MS, easing: Easing.in(Easing.quad) }, (done) => {
        if (done) scheduleOnRN(reveal);
      }),
      withTiming(0, { duration: reduced ? 160 : HALF_FLIP_MS, easing: Easing.out(Easing.quad) }),
    );
  }, [meal, reduced, turn]);

  const flipStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - turn.value }
      : { transform: [{ perspective: 900 }, { rotateY: `${turn.value * 90}deg` }], opacity: 1 - turn.value * 0.3 },
  );

  const m = mealTotals(shown);

  return (
    <Animated.View style={flipStyle}>
      <Card index={index} style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <ThemedText variant="label" color="textSubtle">
            {t(MEAL_KEYS[shown.type])}
          </ThemedText>
          <ThemedText variant="bodyStrong">{m.calories} kcal</ThemedText>
        </View>
        <ThemedText variant="subheading" accessibilityLiveRegion="polite">
          {shown.name}
        </ThemedText>
        <View style={{ gap: 2 }}>
          {shown.dishes.map((d, di) => (
            <View key={di} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <ThemedText style={{ flex: 1 }}>
                {d.name}
                {d.local_name && d.local_name !== d.name ? <ThemedText color="textMuted">{` (${d.local_name})`}</ThemedText> : null}
              </ThemedText>
              <ThemedText color="textMuted">
                {Math.round(d.grams)} g · {Math.round(d.calories)} kcal
              </ThemedText>
            </View>
          ))}
        </View>
        <ThemedText variant="caption" color="textMuted">
          Protein {m.proteinG} g · Carbs {m.carbsG} g · Fat {m.fatG} g · Fibre {m.fibreG} g
        </ThemedText>
        {busy ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 52 }}>
            <ActivityIndicator color={colors.primary} />
            <ThemedText color="textMuted">{t('plan.swapping')}</ThemedText>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            <Button title={t('plan.swap')} icon="swap-horizontal" variant="secondary" disabled={swapDisabled} onPress={onSwap} style={{ flex: 1 }} />
            <Button title={t('plan.log')} icon="add" onPress={onLog} style={{ flex: 1 }} />
          </View>
        )}
      </Card>
    </Animated.View>
  );
}
