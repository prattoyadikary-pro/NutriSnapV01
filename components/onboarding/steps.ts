import type { ComponentType } from 'react';

import { DEFAULT_COUNTRY_CODE } from '@/constants/countries';
import { goalNeedsPace, type Profile } from '@/lib/profile';
import { cmToFtIn, formatOneDecimal, ftInToCm, kgToLb, lbToKg } from '@/lib/units';
import {
  parseDecimal,
  requireChoice,
  validateAge,
  validateAvoidFoods,
  validateBodyFat,
  validateHeightCm,
  validateHeightFtIn,
  validateName,
  validateWeight,
} from '@/lib/validation';

import { ActivityStep } from './ActivityStep';
import { AgeStep } from './AgeStep';
import { BodyTypeStep } from './BodyTypeStep';
import { CountryStep } from './CountryStep';
import { DietStep } from './DietStep';
import { GoalStep } from './GoalStep';
import { HeightStep } from './HeightStep';
import { NameStep } from './NameStep';
import { PaceStep } from './PaceStep';
import { SexStep } from './SexStep';
import type { Draft, StepProps } from './types';
import { WeightStep } from './WeightStep';

export type StepDef = {
  key: string;
  title: (draft: Draft) => string;
  subtitle?: string;
  Component: ComponentType<StepProps>;
  validate: (draft: Draft) => string | null;
  /** Shows a "Skip" link that clears the answer. */
  skip?: Partial<Draft>;
  /** The step owns its own scrolling (e.g. a long list). */
  selfScrolling?: boolean;
  /** Only include the step when this returns true. */
  when?: (draft: Draft) => boolean;
};

export const INITIAL_DRAFT: Draft = {
  name: '',
  age: '',
  heightUnit: 'cm',
  heightCm: '',
  heightFt: '',
  heightIn: '',
  weightUnit: 'kg',
  weight: '',
  countryCode: DEFAULT_COUNTRY_CODE,
  bodyFat: '',
  avoidFoods: '',
};

export const STEPS: StepDef[] = [
  {
    key: 'name',
    title: () => "Hi there! What's your name?",
    subtitle: "We'll use it to make NutriSnap feel like yours.",
    Component: NameStep,
    validate: (d) => validateName(d.name),
  },
  {
    key: 'sex',
    title: (d) => `Nice to meet you, ${d.name.trim()}! What's your sex?`,
    subtitle: 'Only used to estimate your calorie needs.',
    Component: SexStep,
    validate: (d) => requireChoice(d.sex),
  },
  {
    key: 'age',
    title: () => 'How old are you?',
    subtitle: 'Your age changes how many calories your body uses.',
    Component: AgeStep,
    validate: (d) => validateAge(d.age),
  },
  {
    key: 'height',
    title: () => 'How tall are you?',
    Component: HeightStep,
    validate: (d) => (d.heightUnit === 'cm' ? validateHeightCm(d.heightCm) : validateHeightFtIn(d.heightFt, d.heightIn)),
  },
  {
    key: 'weight',
    title: () => 'What do you weigh right now?',
    subtitle: 'A rough number is fine. You can update it any time.',
    Component: WeightStep,
    validate: (d) => validateWeight(d.weight, d.weightUnit),
  },
  {
    key: 'activity',
    title: () => 'How active are you on a normal week?',
    Component: ActivityStep,
    validate: (d) => requireChoice(d.activity),
  },
  {
    key: 'country',
    title: () => 'Where do you live?',
    subtitle: "We'll suggest foods that are easy to find near you.",
    Component: CountryStep,
    validate: (d) => requireChoice(d.countryCode),
    selfScrolling: true,
  },
  {
    key: 'body',
    title: () => 'What best describes your body?',
    subtitle: 'Optional. It helps us fine-tune your targets.',
    Component: BodyTypeStep,
    validate: (d) => validateBodyFat(d.bodyFat),
    skip: { bodyFat: '', bodyType: undefined },
  },
  {
    key: 'goal',
    title: () => "What's your main goal?",
    Component: GoalStep,
    validate: (d) => requireChoice(d.goal),
  },
  {
    key: 'diet',
    title: () => 'How do you like to eat?',
    subtitle: "We'll only suggest foods that fit.",
    Component: DietStep,
    validate: (d) => requireChoice(d.diet) ?? validateAvoidFoods(d.avoidFoods),
  },
  {
    key: 'pace',
    title: (d) => (d.goal === 'lose' ? 'How fast do you want to lose weight?' : 'How fast do you want to gain?'),
    subtitle: 'Slower changes are easier to keep up.',
    Component: PaceStep,
    validate: (d) => requireChoice(d.pace),
    when: (d) => goalNeedsPace(d.goal),
  },
];

export function visibleSteps(draft: Draft): StepDef[] {
  return STEPS.filter((s) => !s.when || s.when(draft));
}

/** Turn a saved profile back into editable answers (used by Settings). */
export function profileToDraft(p: Profile): Draft {
  const { ft, inch } = cmToFtIn(p.heightCm);
  return {
    name: p.name,
    sex: p.sex,
    age: String(p.age),
    heightUnit: p.heightUnit,
    heightCm: formatOneDecimal(p.heightCm),
    heightFt: String(ft),
    heightIn: String(inch),
    weightUnit: p.weightUnit,
    weight: formatOneDecimal(p.weightUnit === 'kg' ? p.weightKg : kgToLb(p.weightKg)),
    activity: p.activity,
    countryCode: p.countryCode,
    bodyFat: p.bodyFatPct !== undefined ? formatOneDecimal(p.bodyFatPct) : '',
    bodyType: p.bodyType,
    goal: p.goal,
    diet: p.diet,
    avoidFoods: p.avoidFoods,
    pace: p.pace,
  };
}

/** Turn a fully validated draft into a saved profile (metric units). */
export function buildProfile(d: Draft): Profile {
  if (!d.sex || !d.activity || !d.goal || !d.diet) throw new Error('Onboarding draft is incomplete');
  const heightCm =
    d.heightUnit === 'cm' ? parseDecimal(d.heightCm) : ftInToCm(Number(d.heightFt), Number(d.heightIn || 0));
  const weight = parseDecimal(d.weight);
  const bodyFat = d.bodyFat.trim() ? parseDecimal(d.bodyFat) : undefined;

  return {
    name: d.name.trim(),
    sex: d.sex,
    age: Number(d.age),
    heightCm: Math.round(heightCm * 10) / 10,
    heightUnit: d.heightUnit,
    weightKg: Math.round((d.weightUnit === 'kg' ? weight : lbToKg(weight)) * 10) / 10,
    weightUnit: d.weightUnit,
    activity: d.activity,
    countryCode: d.countryCode,
    bodyFatPct: bodyFat,
    bodyType: bodyFat === undefined ? d.bodyType : undefined,
    goal: d.goal,
    diet: d.diet,
    avoidFoods: d.avoidFoods.trim(),
    pace: goalNeedsPace(d.goal) ? d.pace : undefined,
    completedAt: new Date().toISOString(),
  };
}
