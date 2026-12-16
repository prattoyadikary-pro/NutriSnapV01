import type { ActivityLevel } from '@/lib/profile';

import { ChoiceList, type Choice } from './ChoiceList';
import type { StepProps } from './types';

const choices: Choice<ActivityLevel>[] = [
  { value: 'sedentary', title: 'Sedentary', description: 'Mostly sitting, little or no exercise', icon: 'desktop-outline' },
  { value: 'light', title: 'Lightly active', description: 'Light exercise or walks 1–3 days a week', icon: 'walk-outline' },
  { value: 'moderate', title: 'Moderately active', description: 'Moderate exercise 3–5 days a week', icon: 'bicycle-outline' },
  { value: 'very', title: 'Very active', description: 'Hard exercise 6–7 days a week', icon: 'barbell-outline' },
  { value: 'extreme', title: 'Extremely active', description: 'Physical job plus hard daily training', icon: 'flame-outline' },
];

export function ActivityStep({ draft, update, error }: StepProps) {
  return (
    <ChoiceList choices={choices} value={draft.activity} onChange={(activity) => update({ activity })} error={error} />
  );
}
