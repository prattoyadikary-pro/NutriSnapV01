import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { useAuth } from '@/lib/auth';
import { useFoodLog } from '@/lib/foodLog';
import {
  LOW_CONFIDENCE,
  MEAL_TYPE_LABELS,
  mealTypeForTime,
  scaleItem,
  sumItems,
  type MealAnalysis,
  type MealItem,
  type MealType,
} from '@/lib/meals';
import { analyzeMealPhoto, deleteMealPhoto, preparePhoto, ScanError, uploadMealPhoto } from '@/lib/scan';
import { useTheme } from '@/lib/useTheme';

type State =
  | { kind: 'idle' }
  | { kind: 'analyzing'; uri: string }
  | { kind: 'result'; uri: string; analysis: MealAnalysis; photoPath: string }
  | { kind: 'error'; uri?: string; message: string; permission?: boolean; limit?: boolean };

const PORTIONS = [0.5, 1, 1.5, 2];
const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export default function ScanScreen() {
  const { spacing } = useTheme();
  const { session } = useAuth();
  const { addMeal } = useFoodLog();
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function pick(source: 'camera' | 'library') {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setState({
        kind: 'error',
        permission: true,
        message:
          source === 'camera'
            ? 'NutriSnap needs camera access to scan meals. You can turn it on in Settings.'
            : 'NutriSnap needs photo access to scan a saved picture. You can turn it on in Settings.',
      });
      return;
    }

    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    const userId = session?.user.id;
    if (!userId) {
      setState({ kind: 'error', message: 'Please log in again to scan meals.' });
      return;
    }

    setState({ kind: 'analyzing', uri: asset.uri });
    let photoPath: string | null = null;
    try {
      const base64 = await preparePhoto(asset.uri, asset.width, asset.height);
      photoPath = await uploadMealPhoto(base64, userId);
      const analysis = await analyzeMealPhoto(photoPath);
      setState({ kind: 'result', uri: asset.uri, analysis, photoPath });
    } catch (e) {
      // No result, so don't keep the photo.
      if (photoPath) deleteMealPhoto(photoPath);
      setState({
        kind: 'error',
        uri: asset.uri,
        limit: e instanceof ScanError && e.kind === 'limit',
        message: e instanceof ScanError ? e.message : "Sorry, we couldn't analyse that photo. Please try again.",
      });
    }
  }

  async function save(items: MealItem[], mealType: MealType, photoPath: string) {
    await addMeal({ items, mealType, source: 'scan', photoPath });
    setState({ kind: 'idle' });
    router.navigate('/');
  }

  function discard(photoPath: string) {
    deleteMealPhoto(photoPath);
    setState({ kind: 'idle' });
  }

  return (
    <Screen title="Scan" subtitle="Snap a meal and we'll estimate what's in it.">
      {state.kind === 'idle' ? <Start onPick={pick} /> : null}

      {state.kind === 'analyzing' ? (
        <Card style={{ alignItems: 'center', gap: spacing.md }}>
          <Photo uri={state.uri} />
          <ActivityIndicator size="large" />
          <ThemedText color="textMuted">Looking at your meal…</ThemedText>
        </Card>
      ) : null}

      {state.kind === 'error' ? (
        <Card style={{ alignItems: 'center', gap: spacing.md }}>
          {state.uri ? <Photo uri={state.uri} /> : null}
          {state.limit ? <ThemedText variant="subheading">That’s all for today</ThemedText> : null}
          <ThemedText style={{ textAlign: 'center' }}>{state.message}</ThemedText>
          {state.permission ? (
            <Button title="Open Settings" variant="secondary" onPress={() => Linking.openSettings()} />
          ) : null}
          <Button
            title={state.limit ? 'OK' : 'Try again'}
            variant={state.limit ? 'secondary' : 'primary'}
            onPress={() => setState({ kind: 'idle' })}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      ) : null}

      {state.kind === 'result' ? (
        <Result
          uri={state.uri}
          analysis={state.analysis}
          onSave={(items, mealType) => save(items, mealType, state.photoPath)}
          onRetake={() => discard(state.photoPath)}
        />
      ) : null}
    </Screen>
  );
}

function Start({ onPick }: { onPick: (source: 'camera' | 'library') => void }) {
  const { colors, spacing } = useTheme();
  return (
    <>
      <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
        <View
          style={{
            width: 88,
            height: 88,
            borderRadius: 44,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: spacing.xs,
          }}>
          <Ionicons name="camera" size={40} color={colors.primary} />
        </View>
        <ThemedText variant="heading">Snap your meal</ThemedText>
        <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
          Take a photo from above with the whole plate in view. You can adjust portions before saving.
        </ThemedText>
        <Button
          title="Take photo"
          icon="camera-outline"
          onPress={() => onPick('camera')}
          style={{ alignSelf: 'stretch', marginTop: spacing.xs }}
        />
        <Button
          title="Choose from photos"
          icon="images-outline"
          variant="secondary"
          onPress={() => onPick('library')}
          style={{ alignSelf: 'stretch' }}
        />
      </Card>
      <View style={{ flexDirection: 'row', gap: spacing.xs, paddingHorizontal: spacing.xs }}>
        <Ionicons name="information-circle-outline" size={16} color={colors.textSubtle} style={{ marginTop: 2 }} />
        <ThemedText variant="caption" color="textSubtle" style={{ flex: 1 }}>
          Your photo is saved privately to your account and sent to Anthropic’s Claude to estimate nutrition.
          Results are estimates, so check them before saving. Free accounts get 5 scans a day.
        </ThemedText>
      </View>
    </>
  );
}

function Photo({ uri }: { uri: string }) {
  const { radius } = useTheme();
  return (
    <Image
      source={{ uri }}
      accessibilityLabel="Your meal photo"
      style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md }}
      resizeMode="cover"
    />
  );
}

function Result({
  uri,
  analysis,
  onSave,
  onRetake,
}: {
  uri: string;
  analysis: MealAnalysis;
  onSave: (items: MealItem[], mealType: MealType) => Promise<void>;
  onRetake: () => void;
}) {
  const { colors, spacing, radius } = useTheme();
  // Portion multiplier per item; null = removed.
  const [factors, setFactors] = useState<(number | null)[]>(() => analysis.items.map(() => 1));
  const [mealType, setMealType] = useState<MealType>(() => mealTypeForTime(new Date()));
  const [saving, setSaving] = useState(false);

  if (!analysis.isFood) {
    return (
      <Card style={{ alignItems: 'center', gap: spacing.md }}>
        <Photo uri={uri} />
        <ThemedText variant="subheading">We couldn’t spot any food</ThemedText>
        <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
          {analysis.notes || 'Try again with the plate in good light, photographed from above.'}
        </ThemedText>
        <ScansLeft count={analysis.scansLeft} />
        <Button title="Try another photo" onPress={onRetake} style={{ alignSelf: 'stretch' }} />
      </Card>
    );
  }

  const chosen = analysis.items
    .map((item, i) => (factors[i] === null ? null : scaleItem(item, factors[i] as number)))
    .filter((i): i is MealItem => i !== null);
  const totals = sumItems(chosen);

  return (
    <View style={{ gap: spacing.md }}>
      <Photo uri={uri} />

      <Card tone="tinted" style={{ alignItems: 'center' }}>
        <ThemedText variant="label" color="textMuted">
          Estimated total
        </ThemedText>
        <ThemedText variant="display">{totals.calories.toLocaleString('en-US')}</ThemedText>
        <ThemedText color="textMuted">
          kcal · P {totals.proteinG} g · C {totals.carbsG} g · F {totals.fatG} g
        </ThemedText>
      </Card>

      {analysis.notes || analysis.confidence === 'low' ? (
        <ThemedText variant="caption" color="textMuted">
          {analysis.confidence === 'low' ? 'Some items are uncertain: please check them closely. ' : ''}
          {analysis.notes}
        </ThemedText>
      ) : null}
      <ScansLeft count={analysis.scansLeft} />

      {analysis.items.map((item, i) => {
        const factor = factors[i];
        const removed = factor === null;
        const shown = removed ? item : scaleItem(item, factor);
        return (
          <Card key={i} style={{ opacity: removed ? 0.5 : 1, gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <ThemedText variant="bodyStrong" style={{ textDecorationLine: removed ? 'line-through' : 'none' }}>
                  {item.name}
                </ThemedText>
                {item.localName ? (
                  <ThemedText variant="caption" color="textMuted">
                    {item.localName}
                  </ThemedText>
                ) : null}
                <ThemedText variant="caption" color="textMuted">
                  {item.portion || `about ${shown.grams} g`}
                </ThemedText>
                {item.confidence !== undefined && item.confidence < LOW_CONFIDENCE ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                    <Ionicons name="alert-circle-outline" size={14} color={colors.warning} />
                    <ThemedText variant="caption" color="warning">
                      Not sure about this one: please check it
                    </ThemedText>
                  </View>
                ) : null}
              </View>
              <ThemedText variant="bodyStrong">{shown.calories} kcal</ThemedText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={removed ? `Add ${item.name} back` : `Remove ${item.name}`}
                hitSlop={10}
                onPress={() => setFactors((f) => f.map((v, j) => (j === i ? (removed ? 1 : null) : v)))}>
                <Ionicons
                  name={removed ? 'add-circle-outline' : 'close-circle-outline'}
                  size={24}
                  color={removed ? colors.primary : colors.textSubtle}
                />
              </Pressable>
            </View>
            {!removed ? (
              <>
                <ThemedText variant="caption" color="textSubtle">
                  P {shown.proteinG} g · C {shown.carbsG} g · F {shown.fatG} g · Fibre {shown.fibreG} g
                </ThemedText>
                <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  {PORTIONS.map((p) => {
                    const active = factor === p;
                    return (
                      <Pressable
                        key={p}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${p} times the portion`}
                        onPress={() => setFactors((f) => f.map((v, j) => (j === i ? p : v)))}
                        style={{
                          paddingVertical: 6,
                          paddingHorizontal: spacing.sm,
                          borderRadius: radius.pill,
                          backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        }}>
                        <ThemedText variant="caption" style={{ color: active ? colors.onPrimary : colors.textMuted }}>
                          {p === 0.5 ? '½' : p === 1.5 ? '1½' : p}×
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </Card>
        );
      })}

      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="label" color="textMuted">
          Add to
        </ThemedText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {MEAL_TYPES.map((t) => {
            const active = t === mealType;
            return (
              <Pressable
                key={t}
                accessibilityRole="radio"
                accessibilityState={{ selected: active, checked: active }}
                onPress={() => setMealType(t)}
                style={{
                  paddingVertical: spacing.xs,
                  paddingHorizontal: spacing.md,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? colors.primarySoft : colors.surface,
                }}>
                <ThemedText variant="bodyStrong" style={{ color: active ? colors.primary : colors.textMuted }}>
                  {MEAL_TYPE_LABELS[t]}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Button
        title={saving ? 'Saving…' : `Add to today (${totals.calories} kcal)`}
        icon="checkmark"
        disabled={saving || chosen.length === 0}
        onPress={async () => {
          setSaving(true);
          await onSave(chosen, mealType);
        }}
      />
      <Button title="Retake photo" variant="secondary" onPress={onRetake} disabled={saving} />
    </View>
  );
}

function ScansLeft({ count }: { count?: number }) {
  if (count === undefined) return null;
  return (
    <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
      {count === 0
        ? "That was today's last free scan."
        : `${count} free scan${count === 1 ? '' : 's'} left today`}
    </ThemedText>
  );
}
