import type { Pace } from '@/lib/profile';
import { formatOneDecimal, kgToLb } from '@/lib/units';

import { ChoiceList, type Choice } from './ChoiceList';
import type { StepProps } from './types';

/** Approximate weekly change in kg for each pace. */
const RATES_KG: Record<'lose' | 'gain', Record<Pace, number>> = {
  lose: { slow: 0.25, moderate: 0.5, fast: 0.75 },
  gain: { slow: 0.1, moderate: 0.25, fast: 0.5 },
};

export function PaceStep({ draft, update, error }: StepProps) {
  const direction = draft.goal === 'lose' ? 'lose' : 'gain';
  const verb = direction === 'lose' ? 'Lose' : 'Gain';

  const rate = (pace: Pace) => {
    const kg = RATES_KG[direction][pace];
    return draft.weightUnit === 'lb' ? `${formatOneDecimal(kgToLb(kg))} lbs` : `${kg} kg`;
  };

  const choices: Choice<Pace>[] = [
    { value: 'slow', title: 'Slow and steady', description: `${verb} about ${rate('slow')} a week. Easiest to stick with.`, icon: 'leaf-outline' },
    { value: 'moderate', title: 'Moderate', description: `${verb} about ${rate('moderate')} a week. A good balance.`, icon: 'speedometer-outline' },
    { value: 'fast', title: 'Fast', description: `${verb} about ${rate('fast')} a week. Needs more discipline.`, icon: 'rocket-outline' },
  ];

  return <ChoiceList choices={choices} value={draft.pace} onChange={(pace) => update({ pace })} error={error} />;
}
