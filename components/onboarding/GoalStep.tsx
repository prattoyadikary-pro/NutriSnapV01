import type { Goal } from '@/lib/profile';

import { ChoiceList, type Choice } from './ChoiceList';
import type { StepProps } from './types';

const choices: Choice<Goal>[] = [
  { value: 'lose', title: 'Lose weight', description: 'Eat a little less than you burn', icon: 'trending-down' },
  { value: 'maintain', title: 'Maintain', description: 'Stay where you are, eat balanced', icon: 'swap-horizontal' },
  { value: 'gain', title: 'Gain weight', description: 'Eat a little more than you burn', icon: 'trending-up' },
  { value: 'bulk', title: 'Bulk up', description: 'Build muscle with extra protein', icon: 'barbell' },
];

export function GoalStep({ draft, update, error }: StepProps) {
  // Clear the pace when switching to "maintain" so it isn't saved by mistake.
  return (
    <ChoiceList
      choices={choices}
      value={draft.goal}
      onChange={(goal) => update(goal === 'maintain' ? { goal, pace: undefined } : { goal })}
      error={error}
    />
  );
}
