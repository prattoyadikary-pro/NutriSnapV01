import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { DayCarousel } from '@/components/plan/DayCarousel';
import { PlanMealCard } from '@/components/plan/PlanMealCard';
import { Illustration } from '@/components/ui/Illustration';
import { useToast } from '@/components/ui/Toast';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { useFoodLog } from '@/lib/foodLog';
import { calculateTargets } from '@/lib/nutrition';
import {
  dayTotals,
  generatePlan,
  loadLatestPlan,
  planDayIndex,
  planMealToItems,
  PlanError,
  swapPlanMeal,
  type Budget,
  type MealPlan,
  type PlanMeal,
} from '@/lib/plans';
import { useProfile } from '@/lib/profile';
import { MEAL_KEYS, useI18n, type StringKey } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

const BUDGETS: { value: Budget; label: StringKey }[] = [
  { value: 'low', label: 'plan.budgetLow' },
  { value: 'medium', label: 'plan.budgetMedium' },
  { value: 'high', label: 'plan.budgetHigh' },
];

export default function PlanScreen() {
  const { spacing } = useTheme();
  const { t } = useI18n();
  const { profile } = useProfile();
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);

  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    loadLatestPlan()
      .then((p) => {
        if (cancelled) return;
        setPlan(p);
        setLoadError(null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Couldn't load your plan.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useFocusEffect(load);

  return (
    <Screen title={t('plan.title')} subtitle={t('plan.subtitle')}>
      {loading ? (
        <ActivityIndicator accessibilityLabel={t('common.loading')} style={{ marginVertical: spacing.xl }} />
      ) : loadError ? (
        <Card style={{ gap: spacing.xs }}>
          <ThemedText color="danger">{loadError}</ThemedText>
          <Button
            title={t('common.tryAgain')}
            variant="secondary"
            icon="refresh"
            onPress={() => {
              setLoading(true);
              load();
            }}
          />
        </Card>
      ) : !plan || showForm ? (
        <NewPlanForm
          canCancel={!!plan}
          onCancel={() => setShowForm(false)}
          onCreate={async (days, budget) => {
            if (!targets) return;
            const p = await generatePlan(days, budget, targets);
            setPlan(p);
            setShowForm(false);
          }}
        />
      ) : (
        <PlanView key={plan.id} plan={plan} onChange={setPlan} onNew={() => setShowForm(true)} />
      )}
    </Screen>
  );
}

function NewPlanForm({
  canCancel,
  onCancel,
  onCreate,
}: {
  canCancel: boolean;
  onCancel: () => void;
  onCreate: (days: 1 | 7, budget: Budget) => Promise<void>;
}) {
  const { spacing } = useTheme();
  const { t } = useI18n();
  const [days, setDays] = useState<1 | 7>(7);
  const [budget, setBudget] = useState<Budget>('medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; limit: boolean } | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      await onCreate(days, budget);
    } catch (e) {
      setError({
        message: e instanceof Error ? e.message : "Sorry, we couldn't make a plan this time.",
        limit: e instanceof PlanError && e.kind === 'limit',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <ThemedText variant="subheading">{t('plan.create')}</ThemedText>
      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="label" color="textMuted">
          {t('plan.howLong')}
        </ThemedText>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
          <Chip role="radio" label={t('plan.oneDay')} selected={days === 1} onPress={() => setDays(1)} style={{ flex: 1, alignItems: 'center' }} />
          <Chip role="radio" label={t('plan.sevenDays')} selected={days === 7} onPress={() => setDays(7)} style={{ flex: 1, alignItems: 'center' }} />
        </View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="label" color="textMuted">
          {t('plan.budget')}
        </ThemedText>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
          {BUDGETS.map((b) => (
            <Chip
              key={b.value}
              role="radio"
              label={t(b.label)}
              selected={budget === b.value}
              onPress={() => setBudget(b.value)}
              style={{ flex: 1, alignItems: 'center' }}
            />
          ))}
        </View>
      </View>
      <ThemedText variant="caption" color="textMuted">
        {t('plan.uses')}
      </ThemedText>
      {busy ? (
        <View style={{ alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm }}>
          <Illustration name="loading" size={110} />
          <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
            {t('plan.making')}
            {days === 7 ? ` ${t('plan.makingLong')}` : ''}
          </ThemedText>
        </View>
      ) : (
        <Button title={t('plan.createButton')} icon="sparkles" onPress={create} />
      )}
      {error ? (
        <ThemedText color={error.limit ? 'textMuted' : 'danger'} accessibilityLiveRegion="polite">
          {error.message}
        </ThemedText>
      ) : null}
      {canCancel && !busy ? <Button title={t('plan.backToPlan')} variant="secondary" onPress={onCancel} /> : null}
    </Card>
  );
}

function PlanView({ plan, onChange, onNew }: { plan: MealPlan; onChange: (p: MealPlan) => void; onNew: () => void }) {
  const { colors, spacing } = useTheme();
  const { t } = useI18n();
  const { addMeal } = useFoodLog();
  const toast = useToast();
  const [day, setDay] = useState(() => planDayIndex(plan, new Date()) ?? 0);
  const [busyMeal, setBusyMeal] = useState<string | null>(null);
  const [showShopping, setShowShopping] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());

  const dayIndex = Math.min(day, plan.plan.days.length - 1);
  const current = plan.plan.days[dayIndex];
  const totals = dayTotals(current);
  const tg = plan.plan.targets;
  const todayIndex = planDayIndex(plan, new Date());

  async function swap(mealIndex: number) {
    setBusyMeal(`${dayIndex}-${mealIndex}`);
    try {
      const { plan: next } = await swapPlanMeal(plan.id, dayIndex, mealIndex);
      onChange(next);
    } catch (e) {
      Alert.alert(t('plan.noSwap'), e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusyMeal(null);
    }
  }

  async function log(meal: PlanMeal) {
    try {
      await addMeal({ items: planMealToItems(meal), mealType: meal.type, source: 'manual' });
      toast.show(t('plan.addedText', { meal: meal.name, type: t(MEAL_KEYS[meal.type]) }));
    } catch (e) {
      Alert.alert(t('plan.notAdded'), e instanceof Error ? e.message : 'Please try again.');
    }
  }

  return (
    <View style={{ gap: spacing.md }}>
      {plan.days > 1 ? (
        <DayCarousel plan={plan} day={dayIndex} todayIndex={todayIndex} onChange={setDay} />
      ) : (
      <Card tone="tinted" style={{ gap: 4 }}>
        <ThemedText variant="subheading">
          {plan.days > 1 ? t('plan.day', { n: dayIndex + 1 }) : t('plan.yourDay')}: {totals.calories.toLocaleString('en-US')} {t('common.kcal')}
        </ThemedText>
        <ThemedText variant="caption" color="textMuted">
          {t('plan.dayTarget', {
            kcal: tg.calories.toLocaleString('en-US'),
            p: totals.proteinG,
            tp: tg.protein_g,
            c: totals.carbsG,
            tc: tg.carbs_g,
            f: totals.fatG,
            tf: tg.fat_g,
          })}
        </ThemedText>
      </Card>
      )}

      {plan.days > 1 ? (
        <ThemedText variant="caption" color="textMuted">
          {t('plan.dayTarget', {
            kcal: tg.calories.toLocaleString('en-US'),
            p: totals.proteinG,
            tp: tg.protein_g,
            c: totals.carbsG,
            tc: tg.carbs_g,
            f: totals.fatG,
            tf: tg.fat_g,
          })}
        </ThemedText>
      ) : null}

      {current.meals.map((meal, mi) => {
        return (
          // Keyed by position (not name) so a swapped meal flips in place.
          <PlanMealCard
            key={`${dayIndex}-${mi}`}
            index={mi + 1}
            meal={meal}
            busy={busyMeal === `${dayIndex}-${mi}`}
            swapDisabled={!!busyMeal}
            onSwap={() => swap(mi)}
            onLog={() => log(meal)}
          />
        );
      })}

      <Card style={{ gap: spacing.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showShopping }}
          onPress={() => setShowShopping((s) => !s)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="cart-outline" size={22} color={colors.primary} />
          <ThemedText variant="subheading" style={{ flex: 1 }}>
            {t('plan.shopping', { n: plan.plan.shopping_list.length })}
          </ThemedText>
          <Ionicons name={showShopping ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textSubtle} />
        </Pressable>
        {showShopping
          ? plan.plan.shopping_list.map((s, i) => {
              const done = checked.has(i);
              return (
                <Pressable
                  key={`${s.item}-${i}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  onPress={() =>
                    setChecked((c) => {
                      const next = new Set(c);
                      if (next.has(i)) next.delete(i);
                      else next.add(i);
                      return next;
                    })
                  }
                  style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 }}>
                  <Ionicons name={done ? 'checkbox' : 'square-outline'} size={22} color={done ? colors.primary : colors.textSubtle} />
                  <ThemedText style={{ flex: 1, textDecorationLine: done ? 'line-through' : 'none' }} color={done ? 'textSubtle' : 'text'}>
                    {s.item}
                  </ThemedText>
                  <ThemedText color="textMuted">{s.quantity}</ThemedText>
                </Pressable>
              );
            })
          : null}
      </Card>

      {plan.plan.tips.length ? (
        <Card style={{ gap: spacing.xs }}>
          <ThemedText variant="subheading">{t('plan.tips')}</ThemedText>
          {plan.plan.tips.map((tip, i) => (
            <ThemedText key={i} color="textMuted">
              • {tip}
            </ThemedText>
          ))}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
        <Ionicons name="medkit-outline" size={18} color={colors.textMuted} style={{ marginTop: 2 }} />
        <ThemedText variant="caption" color="textMuted" style={{ flex: 1 }}>
          {plan.plan.medical_note}
        </ThemedText>
      </View>

      <Button title={t('plan.newPlan')} icon="refresh" variant="secondary" onPress={onNew} />
    </View>
  );
}
