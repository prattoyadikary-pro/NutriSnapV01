import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { RemindersButton } from '@/components/RemindersButton';
import { SettingsButton } from '@/components/SettingsButton';
import { MomentumCard } from '@/components/motivation/MomentumCard';
import { ReminderIntro } from '@/components/reminders/ReminderIntro';
import { ThemedText } from '@/components/ThemedText';
import { CalorieRing } from '@/components/today/CalorieRing';
import { DateSwitcher, daysAgo } from '@/components/today/DateSwitcher';
import { InsightsCard } from '@/components/today/InsightsCard';
import { MealGroups } from '@/components/today/MealGroups';
import { NutrientBars } from '@/components/today/NutrientBars';
import { WaterCard } from '@/components/today/WaterCard';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { LOAD_DAYS, useDayLog, useFoodLog } from '@/lib/foodLog';
import { buildInsights } from '@/lib/insights';
import { localDayKey, type MealType } from '@/lib/meals';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

export default function TodayScreen() {
  const { colors, spacing } = useTheme();
  const { t } = useI18n();
  const { profile } = useProfile();
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);
  const [date, setDate] = useState(() => new Date());
  const day = localDayKey(date);
  const isToday = daysAgo(date) === 0;

  // Everything below is worked out from the meal log, so it updates as soon as meals change.
  const { meals, totals } = useDayLog(date);
  const { loading, error, refresh, removeMeal } = useFoodLog();

  const insights = useMemo(
    () =>
      targets
        ? buildInsights({
            totals,
            targets,
            mealCount: meals.length,
            now: new Date(),
            dayComplete: !isToday,
            countryCode: profile?.countryCode,
            diet: profile?.diet,
            avoidFoods: profile?.avoidFoods,
          })
        : [],
    [targets, totals, meals.length, isToday, profile?.countryCode, profile?.diet, profile?.avoidFoods],
  );

  function searchFood(mealType?: MealType) {
    router.push({
      pathname: '/food/search',
      params: { ...(mealType ? { meal: mealType } : {}), ...(isToday ? {} : { date: day }) },
    });
  }

  return (
    <Screen
      title={isToday && profile ? t('today.hi', { name: profile.name }) : t('today.yourDay')}
      subtitle={isToday ? t('today.subtitle') : undefined}
      action={
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          <RemindersButton />
          <SettingsButton />
        </View>
      }
      onRefresh={refresh}>
      <DateSwitcher date={date} onChange={setDate} maxDaysBack={LOAD_DAYS - 1} />

      <Card index={1} style={{ alignItems: 'center', gap: spacing.md }}>
        {loading && meals.length === 0 ? (
          <SkeletonLoader kind="ring" />
        ) : targets ? (
          <>
            <CalorieRing eaten={totals.calories} target={targets.calories} />
            <NutrientBars
              bars={[
                { label: t('nutrient.protein'), eaten: totals.proteinG, target: targets.proteinG, color: 'protein' },
                { label: t('nutrient.carbs'), eaten: totals.carbsG, target: targets.carbsG, color: 'carbs' },
                { label: t('nutrient.fat'), eaten: totals.fatG, target: targets.fatG, color: 'fat' },
                { label: t('nutrient.fibre'), eaten: totals.fibreG, target: targets.fibreG, color: 'success' },
              ]}
            />
          </>
        ) : (
          <ThemedText variant="display">{totals.calories.toLocaleString('en-US')} kcal</ThemedText>
        )}
      </Card>

      {isToday ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button title={t('today.scanMeal')} icon="camera" onPress={() => router.navigate('/scan')} style={{ flex: 1 }} />
          <Button title={t('today.searchFood')} icon="search" variant="secondary" onPress={() => searchFood()} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button title={t('today.addToDay')} icon="add" variant="secondary" onPress={() => searchFood()} />
      )}

      {isToday ? <MomentumCard index={2} /> : null}

      {isToday ? (
        <AnimatedPressable accessibilityRole="button" onPress={() => router.navigate('/coach')}>
          <Card index={2} tone="tinted" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chatbubbles" size={20} color={colors.onPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText variant="bodyStrong">{t('coach.todayCard')}</ThemedText>
              <ThemedText variant="caption" color="textMuted">
                {t('coach.todayHint')}
              </ThemedText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
          </Card>
        </AnimatedPressable>
      ) : null}

      <InsightsCard index={2} insights={insights} title={isToday ? t('today.insights') : t('today.insightsPast')} />

      {targets ? <WaterCard index={3} day={day} goalMl={targets.waterMl} /> : null}

      {error ? (
        <Card style={{ gap: spacing.xs }}>
          <ThemedText color="danger">{error}</ThemedText>
          <Button title={t('common.tryAgain')} variant="secondary" icon="refresh" onPress={refresh} />
        </Card>
      ) : null}

      {loading && meals.length === 0 ? (
        <SkeletonLoader kind="list" rows={3} />
      ) : (
        <MealGroups meals={meals} onRemove={(m) => removeMeal(m.id)} onAdd={searchFood} isToday={isToday} startIndex={4} />
      )}

      <AnimatedPressable accessibilityRole="button" onPress={() => router.push('/weekly')}>
        <Card index={6} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="stats-chart" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong">{t('today.weekly')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {t('today.weeklyHint')}
            </ThemedText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Card>
      </AnimatedPressable>
      {isToday ? <ReminderIntro /> : null}
    </Screen>
  );
}
