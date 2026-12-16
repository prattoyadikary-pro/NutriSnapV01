import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { ProgressBar } from '@/components/ProgressBar';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable, haptic } from '@/components/ui/AnimatedPressable';
import { dayTotals, type MealPlan } from '@/lib/plans';
import { useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = {
  plan: MealPlan;
  day: number;
  todayIndex: number | null;
  onChange: (day: number) => void;
};

const GAP = 12;

/**
 * Swipeable day cards. Swipe (or tap) to choose a day; the meals below follow.
 * Cards either side shrink slightly. Snaps one card at a time with a haptic tick.
 */
export function DayCarousel({ plan, day, todayIndex, onChange }: Props) {
  const { width } = useWindowDimensions();
  const { spacing } = useTheme();
  const cardWidth = Math.min(width - spacing.md * 2 - 64, 420);
  const interval = cardWidth + GAP;
  const sidePadding = (width - cardWidth) / 2 - (spacing.md + 4);

  const ref = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(day * interval);
  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
  });

  // Keep the carousel in step when the day changes from outside (e.g. first load).
  const shown = useRef(day);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready) return;
    if (shown.current !== day) {
      shown.current = day;
      ref.current?.scrollTo({ x: day * interval, animated: true });
    }
  }, [day, interval, ready, ref]);

  function settle(offset: number) {
    const i = Math.max(0, Math.min(plan.plan.days.length - 1, Math.round(offset / interval)));
    if (i !== shown.current) {
      shown.current = i;
      haptic('selection');
      onChange(i);
    }
  }

  return (
    <Animated.ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={interval}
      decelerationRate="fast"
      disableIntervalMomentum
      onScroll={onScroll}
      scrollEventThrottle={16}
      onLayout={() => {
        ref.current?.scrollTo({ x: day * interval, animated: false });
        setReady(true);
      }}
      onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
      // The screen has horizontal padding; let the carousel run edge to edge.
      style={{ marginHorizontal: -(spacing.md + 4) }}
      contentContainerStyle={{ paddingHorizontal: spacing.md + 4 + sidePadding, gap: GAP }}
      accessibilityRole="adjustable"
      accessibilityLabel="Plan days"
      accessibilityValue={{ text: `Day ${day + 1} of ${plan.plan.days.length}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const next = e.nativeEvent.actionName === 'increment' ? day + 1 : day - 1;
        if (next >= 0 && next < plan.plan.days.length) onChange(next);
      }}>
      {plan.plan.days.map((d, i) => (
        <DayCard
          key={i}
          index={i}
          x={x}
          interval={interval}
          width={cardWidth}
          selected={i === day}
          isToday={i === todayIndex}
          totals={dayTotals(d)}
          targetKcal={plan.plan.targets.calories}
          mealCount={d.meals.length}
          onPress={() => {
            if (i === day) return;
            ref.current?.scrollTo({ x: i * interval, animated: true });
            shown.current = i;
            haptic('selection');
            onChange(i);
          }}
        />
      ))}
    </Animated.ScrollView>
  );
}

function DayCard({
  index,
  x,
  interval,
  width,
  selected,
  isToday,
  totals,
  targetKcal,
  mealCount,
  onPress,
}: {
  index: number;
  x: SharedValue<number>;
  interval: number;
  width: number;
  selected: boolean;
  isToday: boolean;
  totals: ReturnType<typeof dayTotals>;
  targetKcal: number;
  mealCount: number;
  onPress: () => void;
}) {
  const { colors, spacing, radius, shadow } = useTheme();
  const { t } = useI18n();
  const { reduced } = useMotion();

  const style = useAnimatedStyle(() => {
    const d = Math.abs(x.value / interval - index);
    return {
      opacity: interpolate(d, [0, 1], [1, 0.6], 'clamp'),
      transform: [{ scale: reduced ? 1 : interpolate(d, [0, 1], [1, 0.92], 'clamp') }],
    };
  });

  return (
    <Animated.View style={[{ width }, style]}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${isToday ? t('plan.dayToday', { n: index + 1 }) : t('plan.day', { n: index + 1 })}, ${totals.calories} kcal`}
        onPress={onPress}
        haptic="none"
        style={{
          padding: spacing.md,
          gap: spacing.xs,
          borderRadius: radius.lg,
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          borderWidth: 2,
          borderColor: selected ? colors.primary : colors.border,
          boxShadow: selected ? shadow('md') : undefined,
        }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <ThemedText variant="subheading">{t('plan.day', { n: index + 1 })}</ThemedText>
          {isToday ? (
            <View style={{ paddingHorizontal: spacing.xs, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.accentSoft }}>
              <ThemedText variant="caption" style={{ color: colors.accentText }}>
                {t('plan.today')}
              </ThemedText>
            </View>
          ) : null}
        </View>
        <ThemedText variant="heading">
          {totals.calories.toLocaleString('en-US')} <ThemedText color="textMuted">kcal</ThemedText>
        </ThemedText>
        <ProgressBar progress={targetKcal > 0 ? totals.calories / targetKcal : 0} height={6} />
        <ThemedText variant="caption" color="textMuted">
          {t('plan.dayCardMacros', { meals: mealCount, p: totals.proteinG, c: totals.carbsG, f: totals.fatG })}
        </ThemedText>
      </AnimatedPressable>
    </Animated.View>
  );
}
