import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { FoodItemCard } from '@/components/scan/FoodItemCard';
import { ThemedText } from '@/components/ThemedText';
import { TAB_BAR_SPACE } from '@/components/ui/AnimatedTabBar';
import { onFoodPicked } from '@/lib/foodPick';
import {
  LOW_CONFIDENCE,
  MEAL_TYPE_LABELS,
  mealTypeForTime,
  sumItems,
  type MealAnalysis,
  type MealItem,
  type MealType,
} from '@/lib/meals';
import { useTheme } from '@/lib/useTheme';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

type Row = { key: number; item: MealItem };

type Props = {
  uri: string;
  analysis: MealAnalysis;
  onSave: (items: MealItem[], mealType: MealType) => Promise<void>;
  onRetake: () => void;
};

/** Results of a scan: edit the foods and portions, then save the meal. */
export function ScanResult({ uri, analysis, onSave, onRetake }: Props) {
  const { colors, spacing, radius } = useTheme();
  const nextKey = useRef(analysis.items.length);
  const [rows, setRows] = useState<Row[]>(() => analysis.items.map((item, key) => ({ key, item })));
  const [mealType, setMealType] = useState<MealType>(() => mealTypeForTime(new Date()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // "Add a missing food": the Search screen hands the picked food back here.
  useEffect(
    () =>
      onFoodPicked((item) => {
        setRows((r) => [...r, { key: nextKey.current++, item }]);
      }),
    [],
  );

  const items = rows.map((r) => r.item);
  const kept = items.filter((i) => i.grams > 0);
  const totals = sumItems(kept);
  const anyUnsure = items.some((i) => i.confidence !== undefined && i.confidence < LOW_CONFIDENCE);

  function update(key: number, item: MealItem) {
    setRows((r) => r.map((row) => (row.key === key ? { ...row, item } : row)));
  }

  function remove(key: number) {
    setRows((r) => r.filter((row) => row.key !== key));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(kept, mealType);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the meal. Please try again.");
      setSaving(false);
    }
  }

  function retake() {
    if (rows.length === 0) return onRetake();
    Alert.alert('Discard this scan?', 'Your changes and this photo will be removed.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onRetake },
    ]);
  }

  if (!analysis.isFood) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView contentContainerStyle={{ padding: spacing.md + 4, paddingBottom: TAB_BAR_SPACE, gap: spacing.md }}>
          <Card style={{ alignItems: 'center', gap: spacing.md }}>
            <Photo uri={uri} />
            <ThemedText variant="subheading">We couldn’t spot any food</ThemedText>
            <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
              {analysis.notes || 'Try again with the plate in good light, photographed from above.'}
            </ThemedText>
            <ScansLeft count={analysis.scansLeft} />
            <Button title="Try another photo" onPress={onRetake} style={{ alignSelf: 'stretch' }} />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: spacing.md + 4, paddingBottom: spacing.xl, gap: spacing.md }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Discard and go back" hitSlop={10} onPress={retake}>
              <Ionicons name="arrow-back" size={26} color={colors.text} />
            </Pressable>
            <ThemedText variant="title" style={{ flex: 1 }}>
              Your meal
            </ThemedText>
          </View>

          <View>
            <Photo uri={uri} />
            <View
              style={{
                position: 'absolute',
                top: spacing.sm,
                left: spacing.sm,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingVertical: 4,
                paddingHorizontal: spacing.sm,
                borderRadius: radius.pill,
                backgroundColor: 'rgba(0,0,0,0.6)',
              }}>
              <Ionicons name="sparkles" size={14} color="#fff" />
              <ThemedText variant="caption" style={{ color: '#fff', fontWeight: '600' }}>
                AI estimate
              </ThemedText>
            </View>
          </View>

          <ThemedText variant="caption" color="textMuted">
            These numbers are estimates. Check each food, fix names and amounts, then save.
            {anyUnsure ? ' Items marked with ⚠ need a closer look.' : ''}
            {analysis.notes ? ` ${analysis.notes}` : ''}
          </ThemedText>
          <ScansLeft count={analysis.scansLeft} />

          {rows.map((row, i) => (
            <FoodItemCard
              key={row.key}
              index={i}
              item={row.item}
              onChange={(item) => update(row.key, item)}
              onRemove={() => remove(row.key)}
            />
          ))}

          {rows.length === 0 ? (
            <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
              No foods left. Add one below, or retake the photo.
            </ThemedText>
          ) : null}

          <Button
            title="Add a missing food"
            icon="add"
            variant="secondary"
            onPress={() => router.push({ pathname: '/food/search', params: { mode: 'pick', returnTo: '/scan' } })}
          />
          <Button title="Retake photo" variant="secondary" icon="camera-outline" onPress={retake} disabled={saving} />
        </ScrollView>

        {/* Sticky total and save */}
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
            padding: spacing.md,
            // Clear the floating tab bar.
            paddingBottom: TAB_BAR_SPACE,
            gap: spacing.sm,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <ThemedText variant="label" color="textMuted">
              Total
            </ThemedText>
            <ThemedText variant="heading">{totals.calories.toLocaleString('en-US')} kcal</ThemedText>
          </View>
          <ThemedText variant="caption" color="textMuted" style={{ textAlign: 'right', marginTop: -spacing.xs }}>
            Protein {totals.proteinG} g · Carbs {totals.carbsG} g · Fat {totals.fatG} g
          </ThemedText>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
            {MEAL_TYPES.map((t) => (
              <Chip
                key={t}
                role="radio"
                label={MEAL_TYPE_LABELS[t]}
                selected={t === mealType}
                onPress={() => setMealType(t)}
                style={{ flex: 1, alignItems: 'center' }}
              />
            ))}
          </View>
          {error ? (
            <ThemedText variant="caption" color="danger">
              {error}
            </ThemedText>
          ) : null}
          <Button
            title={saving ? 'Saving…' : `Save to ${MEAL_TYPE_LABELS[mealType].toLowerCase()}`}
            icon="checkmark"
            disabled={saving || kept.length === 0}
            onPress={save}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Photo({ uri }: { uri: string }) {
  const { radius } = useTheme();
  return (
    <Image
      source={{ uri }}
      accessibilityLabel="Your meal photo"
      style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md }}
      contentFit="cover"
      transition={200}
    />
  );
}

export function ScansLeft({ count }: { count?: number }) {
  if (count === undefined) return null;
  return (
    <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
      {count === 0 ? "That was today's last free scan." : `${count} free scan${count === 1 ? '' : 's'} left today`}
    </ThemedText>
  );
}
