import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { useFoodLog } from '@/lib/foodLog';
import { getChoice, isPickWaiting, pickFood } from '@/lib/foodPick';
import { choiceToItem, defaultGrams } from '@/lib/foods';
import { MEAL_TYPE_LABELS, mealTypeForTime, plural, roundGrams, type MealType } from '@/lib/meals';
import { useTheme } from '@/lib/useTheme';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** Logging to a past day (from the Today date switcher): use midday of that day. */
function dateFromParam(day?: string): Date | undefined {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return d.toDateString() === new Date().toDateString() ? undefined : d;
}
const AMOUNTS = [0.5, 1, 1.5, 2];

/** Serving picker: choose how much of a food, see the nutrition, then add it. */
export default function ServingScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const params = useLocalSearchParams<{ key: string; mode?: string; meal?: string; date?: string; returnTo?: string }>();
  const choice = getChoice(params.key);
  const { addMeal } = useFoodLog();
  const pickMode = params.mode === 'pick';

  const [grams, setGrams] = useState(() => (choice ? defaultGrams(choice) : 100));
  const [gramsText, setGramsText] = useState(String(grams));
  const [mealType, setMealType] = useState<MealType>(() =>
    MEAL_TYPES.includes(params.meal as MealType) ? (params.meal as MealType) : mealTypeForTime(new Date()),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const item = useMemo(() => (choice ? choiceToItem(choice, grams) : null), [choice, grams]);

  if (!choice || !item) {
    return (
      <View style={{ flex: 1, padding: spacing.lg, gap: spacing.md, justifyContent: 'center' }}>
        <ThemedText style={{ textAlign: 'center' }}>This food isn’t available any more. Please search again.</ThemedText>
        <Button title="Back to search" onPress={() => router.back()} />
      </View>
    );
  }

  function setAmount(g: number) {
    const value = Math.max(1, Math.min(Math.round(g), 3000));
    setGrams(value);
    setGramsText(String(value));
  }

  const step = choice.serving ? Math.max(5, roundGrams(choice.serving.size / 4)) : 10;

  async function add() {
    if (!item) return;
    if (pickMode) {
      if (isPickWaiting()) pickFood(item);
      // Back to the screen that asked for a food (scan results or the meal editor).
      const back = params.returnTo && /^\/(scan|meal\/[0-9a-f-]+)$/.test(params.returnTo) ? params.returnTo : '/scan';
      router.dismissTo(back as Href);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addMeal({ items: [item], mealType, source: 'manual', date: dateFromParam(params.date) });
      router.dismissTo('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Please try again.");
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.md + 4, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <Stack.Screen options={{ title: 'Choose amount' }} />
      <View style={{ gap: 2 }}>
        <ThemedText variant="heading">{choice.name}</ThemedText>
        {choice.brand || choice.localName ? (
          <ThemedText color="textMuted">{[choice.brand, choice.localName].filter(Boolean).join(' · ')}</ThemedText>
        ) : null}
        {choice.verified === false ? (
          <ThemedText variant="caption" color="textSubtle">
            Typical values for this dish (an estimate: recipes vary).
          </ThemedText>
        ) : null}
      </View>

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="label" color="textMuted">
          Amount
        </ThemedText>
        {choice.serving ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {AMOUNTS.map((n) => {
              const g = roundGrams(choice.serving!.size * n);
              const count = n === 0.5 ? '½' : n === 1.5 ? '1½' : String(n);
              const unit = plural(choice.serving!.unit, n);
              return <Chip key={n} label={`${count} ${unit}`} selected={grams === g} onPress={() => setAmount(g)} />;
            })}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <RoundButton icon="remove" label="Less" onPress={() => setAmount(grams - step)} />
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              borderWidth: 2,
              borderColor: colors.border,
              borderRadius: radius.md,
              paddingHorizontal: spacing.sm,
            }}>
            <TextInput
              value={gramsText}
              onChangeText={(t) => {
                const clean = t.replace(/[^0-9]/g, '').slice(0, 4);
                setGramsText(clean);
                const n = Number(clean);
                if (n > 0) setGrams(Math.min(n, 3000));
              }}
              onBlur={() => setGramsText(String(grams))}
              keyboardType="number-pad"
              accessibilityLabel="Amount in grams"
              style={[typography.heading, { flex: 1, color: colors.text, paddingVertical: spacing.xs, textAlign: 'center' }]}
            />
            <ThemedText color="textMuted">g</ThemedText>
          </View>
          <RoundButton icon="add" label="More" onPress={() => setAmount(grams + step)} />
        </View>
      </Card>

      <Card tone="tinted" style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <ThemedText variant="label" color="textMuted">
            Nutrition
          </ThemedText>
          <ThemedText variant="display">{item.calories} kcal</ThemedText>
        </View>
        <ThemedText color="textMuted">
          Protein {item.proteinG} g · Carbs {item.carbsG} g · Fat {item.fatG} g · Fibre {item.fibreG} g
        </ThemedText>
      </Card>

      {!pickMode ? (
        <View style={{ gap: spacing.xs }}>
          <ThemedText variant="label" color="textMuted">
            Add to
          </ThemedText>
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
        </View>
      ) : null}

      {error ? <ThemedText color="danger">{error}</ThemedText> : null}
      <Button
        title={pickMode ? 'Add to meal' : saving ? 'Saving…' : `Add to ${MEAL_TYPE_LABELS[mealType].toLowerCase()}`}
        icon="checkmark"
        disabled={saving}
        onPress={add}
      />
    </ScrollView>
  );
}

function RoundButton({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceMuted,
        opacity: pressed ? 0.6 : 1,
      })}>
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}
