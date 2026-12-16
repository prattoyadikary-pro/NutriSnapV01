import { View } from 'react-native';

import { SegmentedControl } from '@/components/SegmentedControl';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import type { WeightUnit } from '@/lib/profile';
import { formatOneDecimal, kgToLb, lbToKg } from '@/lib/units';
import { useTheme } from '@/lib/useTheme';
import { parseDecimal, validateWeight } from '@/lib/validation';

import type { StepProps } from './types';

export function WeightStep({ draft, update, error, touch, submit }: StepProps) {
  const { spacing } = useTheme();
  const valid = !validateWeight(draft.weight, draft.weightUnit);

  function switchUnit(unit: WeightUnit) {
    if (unit === draft.weightUnit) return;
    if (valid) {
      const n = parseDecimal(draft.weight);
      update({ weightUnit: unit, weight: formatOneDecimal(unit === 'lb' ? kgToLb(n) : lbToKg(n)) });
    } else {
      update({ weightUnit: unit });
    }
  }

  const other = valid
    ? draft.weightUnit === 'kg'
      ? `${formatOneDecimal(kgToLb(parseDecimal(draft.weight)))} lbs`
      : `${formatOneDecimal(lbToKg(parseDecimal(draft.weight)))} kg`
    : null;

  return (
    <View style={{ gap: spacing.md }}>
      <SegmentedControl
        options={[
          { value: 'kg', label: 'kg' },
          { value: 'lb', label: 'lbs' },
        ]}
        value={draft.weightUnit}
        onChange={switchUnit}
      />
      <TextField
        autoFocus
        large
        value={draft.weight}
        onChangeText={(t) => update({ weight: t.replace(/[^0-9.,]/g, '') })}
        onBlur={touch}
        onSubmitEditing={submit}
        placeholder={draft.weightUnit === 'kg' ? 'e.g. 65' : 'e.g. 145'}
        keyboardType="decimal-pad"
        returnKeyType="next"
        maxLength={5}
        suffix={draft.weightUnit === 'kg' ? 'kg' : 'lbs'}
        error={error}
      />
      {other ? (
        <ThemedText variant="caption" color="textSubtle">
          That's about {other}
        </ThemedText>
      ) : null}
    </View>
  );
}
