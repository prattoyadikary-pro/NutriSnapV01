import type {
  ActivityLevel,
  BodyType,
  Diet,
  Goal,
  HeightUnit,
  Pace,
  Sex,
  WeightUnit,
} from '@/lib/profile';

/** Answers while onboarding is in progress. Text inputs stay as raw strings. */
export type Draft = {
  name: string;
  sex?: Sex;
  age: string;
  heightUnit: HeightUnit;
  heightCm: string;
  heightFt: string;
  heightIn: string;
  weightUnit: WeightUnit;
  weight: string;
  activity?: ActivityLevel;
  countryCode: string;
  bodyFat: string;
  bodyType?: BodyType;
  goal?: Goal;
  diet?: Diet;
  avoidFoods: string;
  pace?: Pace;
};

export type StepProps = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  /** Error to display, or null. Only set once the user has tried to continue or left a field. */
  error: string | null;
  /** Mark the step as touched so errors start showing (call on blur). */
  touch: () => void;
  /** Same as tapping Next (used by the keyboard's return key). */
  submit: () => void;
};
