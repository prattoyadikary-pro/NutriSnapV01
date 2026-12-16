import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import type { Diet } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';
import { requireChoice, validateAvoidFoods } from '@/lib/validation';

import { ChoiceList, type Choice } from './ChoiceList';
import type { StepProps } from './types';

const choices: Choice<Diet>[] = [
  { value: 'nonveg', title: 'Non-vegetarian', description: 'I eat meat, fish and eggs', icon: 'fish-outline' },
  { value: 'vegetarian', title: 'Vegetarian', description: 'No meat or fish', icon: 'leaf-outline' },
  { value: 'vegan', title: 'Vegan', description: 'No animal products at all', icon: 'flower-outline' },
  { value: 'halal', title: 'Halal', description: 'Only halal meat, no pork or alcohol', icon: 'moon-outline' },
];

export function DietStep({ draft, update, error, touch }: StepProps) {
  const { spacing } = useTheme();
  // Once errors are showing, put each one next to the part it belongs to.
  const showErrors = error !== null;
  const dietError = showErrors ? requireChoice(draft.diet) : null;
  const avoidError = showErrors ? validateAvoidFoods(draft.avoidFoods) : null;

  return (
    <View style={{ gap: spacing.lg }}>
      <ChoiceList
        choices={choices}
        value={draft.diet}
        onChange={(diet) => update({ diet })}
        error={dietError}
      />
      <TextField
        label="Allergies or foods to avoid (optional)"
        value={draft.avoidFoods}
        onChangeText={(avoidFoods) => update({ avoidFoods })}
        onBlur={touch}
        placeholder="e.g. peanuts, shrimp, lactose"
        multiline
        maxLength={220}
        error={avoidError}
      />
    </View>
  );
}
