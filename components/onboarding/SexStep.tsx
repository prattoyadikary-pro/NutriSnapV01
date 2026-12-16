import type { Sex } from '@/lib/profile';

import { ChoiceList, type Choice } from './ChoiceList';
import type { StepProps } from './types';

const choices: Choice<Sex>[] = [
  { value: 'male', title: 'Male', icon: 'male' },
  { value: 'female', title: 'Female', icon: 'female' },
];

export function SexStep({ draft, update, error }: StepProps) {
  return <ChoiceList choices={choices} value={draft.sex} onChange={(sex) => update({ sex })} error={error} />;
}
