import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { Card } from '@/components/Card';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';
import { isTeen, MIN_AGE } from '@/lib/validation';

import type { StepProps } from './types';

export function AgeStep({ draft, update, error, touch, submit }: StepProps) {
  const { colors, spacing } = useTheme();
  const age = Number(draft.age);
  const underage = draft.age.trim() !== '' && /^\d+$/.test(draft.age.trim()) && age < MIN_AGE && error;

  return (
    <View style={{ gap: spacing.md }}>
      <TextField
        autoFocus
        large
        value={draft.age}
        onChangeText={(text) => update({ age: text.replace(/[^0-9]/g, '') })}
        onBlur={touch}
        onSubmitEditing={submit}
        placeholder="e.g. 25"
        keyboardType="number-pad"
        returnKeyType="next"
        maxLength={3}
        suffix="years"
        error={underage ? null : error}
      />

      {underage ? (
        <Card tone="flat" style={{ borderColor: colors.danger, flexDirection: 'row', gap: spacing.sm }}>
          <Ionicons name="hand-left-outline" size={24} color={colors.danger} />
          <View style={{ flex: 1, gap: 4 }}>
            <ThemedText variant="bodyStrong">NutriSnap is for ages {MIN_AGE} and up</ThemedText>
            <ThemedText color="textMuted">
              Sorry, you need to be at least {MIN_AGE} to use NutriSnap. A parent, school nurse or doctor can
              help you with healthy eating.
            </ThemedText>
          </View>
        </Card>
      ) : null}

      {isTeen(draft.age) ? (
        <Card tone="flat" style={{ borderColor: colors.warning, flexDirection: 'row', gap: spacing.sm }}>
          <Ionicons name="people-outline" size={24} color={colors.warning} />
          <View style={{ flex: 1, gap: 4 }}>
            <ThemedText variant="bodyStrong">A note for teens</ThemedText>
            <ThemedText color="textMuted">
              Your body is still growing. Please use NutriSnap together with a parent, guardian or doctor, and
              talk to them before changing what you eat.
            </ThemedText>
          </View>
        </Card>
      ) : null}
    </View>
  );
}
