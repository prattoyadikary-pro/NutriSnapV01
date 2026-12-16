import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import {
  describePortion,
  LOW_CONFIDENCE,
  portionPresets,
  portionRange,
  withGrams,
  type MealItem,
} from '@/lib/meals';
import { useTheme } from '@/lib/useTheme';

type Props = {
  item: MealItem;
  onChange: (item: MealItem) => void;
  onRemove: () => void;
};

/** One food on the results screen: name, nutrition, and portion controls that update live. */
export function FoodItemCard({ item, onChange, onRemove }: Props) {
  const { colors, spacing, radius, typography } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  // The range is fixed per card so the slider doesn't jump while dragging.
  const [{ max, step }] = useState(() => portionRange(item));
  const presets = portionPresets(item);
  const lowConfidence = item.confidence !== undefined && item.confidence < LOW_CONFIDENCE;

  function setGrams(g: number) {
    onChange(withGrams(item, Math.max(0, Math.min(g, max))));
  }

  function finishEditing() {
    const name = draftName.replace(/\s+/g, ' ').trim().slice(0, 120);
    // A renamed food is no longer the one the database matched.
    if (name && name !== item.name) onChange({ ...item, name, matchedName: undefined });
    setEditing(false);
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          {editing ? (
            <TextInput
              value={draftName}
              onChangeText={setDraftName}
              onBlur={finishEditing}
              onSubmitEditing={finishEditing}
              autoFocus
              returnKeyType="done"
              maxLength={120}
              accessibilityLabel="Food name"
              style={[
                typography.bodyStrong,
                {
                  color: colors.text,
                  borderBottomWidth: 2,
                  borderBottomColor: colors.primary,
                  paddingVertical: 2,
                },
              ]}
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}. Tap to rename`}
              onPress={() => {
                setDraftName(item.name);
                setEditing(true);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ThemedText variant="bodyStrong" style={{ flexShrink: 1 }}>
                {item.name}
              </ThemedText>
              <Ionicons name="pencil" size={14} color={colors.textSubtle} />
            </Pressable>
          )}
          {item.localName ? (
            <ThemedText variant="caption" color="textMuted">
              {item.localName}
            </ThemedText>
          ) : null}
          <ThemedText variant="caption" color="textMuted">
            {describePortion(item)}
          </ThemedText>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <ThemedText variant="subheading">{item.calories}</ThemedText>
          <ThemedText variant="caption" color="textMuted">
            kcal
          </ThemedText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.name}`}
          hitSlop={10}
          onPress={onRemove}>
          <Ionicons name="trash-outline" size={22} color={colors.textSubtle} />
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Macro label="Protein" value={item.proteinG} color={colors.protein} />
        <Macro label="Carbs" value={item.carbsG} color={colors.carbs} />
        <Macro label="Fat" value={item.fatG} color={colors.fat} />
      </View>

      {item.source === 'database' || item.source === 'off' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="checkmark-circle" size={15} color={colors.success} />
          <ThemedText variant="caption" color="textMuted" style={{ flex: 1 }}>
            {item.source === 'off'
              ? 'Nutrition from Open Food Facts'
              : item.matchedName && item.matchedName.toLowerCase() !== item.name.toLowerCase()
                ? `Nutrition from our food database: ${item.matchedName}`
                : 'Nutrition from our food database'}
          </ThemedText>
        </View>
      ) : null}

      {lowConfidence ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            padding: spacing.xs,
            borderRadius: radius.sm,
            backgroundColor: colors.surfaceMuted,
          }}>
          <Ionicons name="alert-circle" size={16} color={colors.warning} />
          <ThemedText variant="caption" color="warning" style={{ flex: 1 }}>
            The AI isn’t sure about this one. Check the name and amount.
          </ThemedText>
        </View>
      ) : null}

      {/* Portion */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <StepButton icon="remove" label="Less" onPress={() => setGrams(item.grams - step)} disabled={item.grams <= 0} />
        <Slider
          style={{ flex: 1, height: 40 }}
          minimumValue={0}
          maximumValue={max}
          step={5}
          value={Math.min(item.grams, max)}
          onValueChange={setGrams}
          minimumTrackTintColor={colors.primary}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.primary}
          tapToSeek
          accessibilityLabel={`Amount of ${item.name}, ${item.grams} grams`}
        />
        <StepButton icon="add" label="More" onPress={() => setGrams(item.grams + step)} disabled={item.grams >= max} />
      </View>
      {presets.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {presets.map((p) => (
            <Chip
              key={p.label}
              label={p.label}
              selected={item.grams === p.grams}
              accessibilityLabel={`${p.label}, ${p.grams} grams`}
              onPress={() => setGrams(p.grams)}
            />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function Macro({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <ThemedText variant="caption" color="textMuted">
        {label} <ThemedText variant="caption">{value} g</ThemedText>
      </ThemedText>
    </View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: 'add' | 'remove';
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceMuted,
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}>
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}
