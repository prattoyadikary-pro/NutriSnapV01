import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { useFoodLog } from '@/lib/foodLog';
import { MEAL_TYPE_LABELS } from '@/lib/meals';
import { calculateTargets } from '@/lib/nutrition';
import {
  dayTotals,
  generatePlan,
  loadLatestPlan,
  mealTotals,
  planDayIndex,
  planMealToItems,
  PlanError,
  swapPlanMeal,
  type Budget,
  type MealPlan,
  type PlanMeal,
} from '@/lib/plans';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

const BUDGETS: { value: Budget; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export default function PlanScreen() {
  const { spacing } = useTheme();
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
    <Screen title="Plan" subtitle="Meal plans made for your targets, with local, affordable foods.">
      {loading ? (
        <ActivityIndicator style={{ marginVertical: spacing.xl }} />
      ) : loadError ? (
        <Card style={{ gap: spacing.xs }}>
          <ThemedText color="danger">{loadError}</ThemedText>
          <Button
            title="Try again"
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
  const { colors, spacing } = useTheme();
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
      <ThemedText variant="subheading">Create a meal plan</ThemedText>
      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="label" color="textMuted">
          How long?
        </ThemedText>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
          <Chip role="radio" label="1 day" selected={days === 1} onPress={() => setDays(1)} style={{ flex: 1, alignItems: 'center' }} />
          <Chip role="radio" label="7 days" selected={days === 7} onPress={() => setDays(7)} style={{ flex: 1, alignItems: 'center' }} />
        </View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="label" color="textMuted">
          Food budget
        </ThemedText>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
          {BUDGETS.map((b) => (
            <Chip
              key={b.value}
              role="radio"
              label={b.label}
              selected={budget === b.value}
              onPress={() => setBudget(b.value)}
              style={{ flex: 1, alignItems: 'center' }}
            />
          ))}
        </View>
      </View>
      <ThemedText variant="caption" color="textMuted">
        The plan uses your targets, goal, country, diet and allergies from your profile. Free accounts can make 1 plan a
        week.
      </ThemedText>
      {busy ? (
        <View style={{ alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm }}>
          <ActivityIndicator color={colors.primary} />
          <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
            Making your plan and checking it against your targets…{days === 7 ? ' This can take up to a minute.' : ''}
          </ThemedText>
        </View>
      ) : (
        <Button title="Create my plan" icon="sparkles" onPress={create} />
      )}
      {error ? (
        <ThemedText color={error.limit ? 'textMuted' : 'danger'} accessibilityLiveRegion="polite">
          {error.message}
        </ThemedText>
      ) : null}
      {canCancel && !busy ? <Button title="Back to my plan" variant="secondary" onPress={onCancel} /> : null}
    </Card>
  );
}

function PlanView({ plan, onChange, onNew }: { plan: MealPlan; onChange: (p: MealPlan) => void; onNew: () => void }) {
  const { colors, spacing } = useTheme();
  const { addMeal } = useFoodLog();
  const [day, setDay] = useState(() => planDayIndex(plan, new Date()) ?? 0);
  const [busyMeal, setBusyMeal] = useState<string | null>(null);
  const [showShopping, setShowShopping] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());

  const dayIndex = Math.min(day, plan.plan.days.length - 1);
  const current = plan.plan.days[dayIndex];
  const totals = dayTotals(current);
  const t = plan.plan.targets;
  const todayIndex = planDayIndex(plan, new Date());

  async function swap(mealIndex: number) {
    setBusyMeal(`${dayIndex}-${mealIndex}`);
    try {
      const { plan: next } = await swapPlanMeal(plan.id, dayIndex, mealIndex);
      onChange(next);
    } catch (e) {
      Alert.alert('No swap this time', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusyMeal(null);
    }
  }

  async function log(meal: PlanMeal) {
    try {
      await addMeal({ items: planMealToItems(meal), mealType: meal.type, source: 'manual' });
      Alert.alert('Added to Today', `${meal.name} was added to ${MEAL_TYPE_LABELS[meal.type].toLowerCase()}.`);
    } catch (e) {
      Alert.alert('Not added', e instanceof Error ? e.message : 'Please try again.');
    }
  }

  return (
    <View style={{ gap: spacing.md }}>
      {plan.days > 1 ? (
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {plan.plan.days.map((_, i) => (
            <Chip
              key={i}
              role="radio"
              label={i === todayIndex ? `Day ${i + 1} · today` : `Day ${i + 1}`}
              selected={i === dayIndex}
              onPress={() => setDay(i)}
            />
          ))}
        </View>
      ) : null}

      <Card tone="tinted" style={{ gap: 4 }}>
        <ThemedText variant="subheading">
          {plan.days > 1 ? `Day ${dayIndex + 1}` : 'Your day'}: {totals.calories.toLocaleString('en-US')} kcal
        </ThemedText>
        <ThemedText variant="caption" color="textMuted">
          Target {t.calories.toLocaleString('en-US')} kcal · Protein {totals.proteinG} / {t.protein_g} g · Carbs {totals.carbsG} /{' '}
          {t.carbs_g} g · Fat {totals.fatG} / {t.fat_g} g
        </ThemedText>
      </Card>

      {current.meals.map((meal, mi) => {
        const m = mealTotals(meal);
        const busy = busyMeal === `${dayIndex}-${mi}`;
        return (
          <Card key={`${dayIndex}-${mi}-${meal.name}`} style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <ThemedText variant="label" color="textSubtle">
                {MEAL_TYPE_LABELS[meal.type]}
              </ThemedText>
              <ThemedText variant="bodyStrong">{m.calories} kcal</ThemedText>
            </View>
            <ThemedText variant="subheading">{meal.name}</ThemedText>
            <View style={{ gap: 2 }}>
              {meal.dishes.map((d, di) => (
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
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <ActivityIndicator color={colors.primary} />
                <ThemedText color="textMuted">Finding another option…</ThemedText>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                <Button
                  title="Swap this meal"
                  icon="swap-horizontal"
                  variant="secondary"
                  disabled={!!busyMeal}
                  onPress={() => swap(mi)}
                  style={{ flex: 1 }}
                />
                <Button title="Log this meal" icon="add" onPress={() => log(meal)} style={{ flex: 1 }} />
              </View>
            )}
          </Card>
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
            Shopping list ({plan.plan.shopping_list.length})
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
          <ThemedText variant="subheading">Tips</ThemedText>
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

      <Button title="Make a new plan" icon="refresh" variant="secondary" onPress={onNew} />
    </View>
  );
}
