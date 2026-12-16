/**
 * Daily calorie and macro targets.
 *
 * Pure functions only (no React, no storage) so they are easy to test.
 * All inputs are metric. See lib/__tests__/nutrition.test.ts for worked examples.
 */
import type { ActivityLevel, Goal, Pace, Profile, Sex } from '@/lib/profile';

export type NutritionInput = Pick<
  Profile,
  'sex' | 'age' | 'heightCm' | 'weightKg' | 'activity' | 'bodyFatPct' | 'goal' | 'pace'
>;

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very: 1.725,
  extreme: 1.9,
};

/** Daily calorie change for each goal and pace (kcal/day). */
export const GOAL_ADJUSTMENTS: Record<Exclude<Goal, 'maintain'>, Record<Pace, number>> = {
  lose: { slow: -250, moderate: -500, fast: -750 },
  gain: { slow: 250, moderate: 400, fast: 500 },
  bulk: { slow: 300, moderate: 400, fast: 500 },
};

/** Protein in grams per kg of body weight. Bulking gets the highest target. */
export const PROTEIN_G_PER_KG: Record<Goal, number> = {
  lose: 2.0, // higher protein helps keep muscle while in a deficit
  maintain: 1.2,
  gain: 1.6,
  bulk: 2.2,
};

/** Share of calories from fat (within the 25–30% range). */
export const FAT_SHARE: Record<Goal, number> = {
  lose: 0.3,
  maintain: 0.3,
  gain: 0.25,
  bulk: 0.25,
};

/** Minimum daily calories, whatever the goal. */
export const CALORIE_FLOOR: Record<Sex, number> = { female: 1200, male: 1500 };

/** Never plan to lose more than this share of body weight per week. */
export const MAX_WEEKLY_LOSS_SHARE = 0.01;
/** Approximate energy in 1 kg of body fat. */
export const KCAL_PER_KG_BODY_WEIGHT = 7700;
/** Protein is capped at this share of calories so carbs and fat still fit. */
export const MAX_PROTEIN_SHARE = 0.35;

export const FIBRE_G_PER_1000_KCAL = 14;
export const WATER_ML_PER_KG = 35;
/** Extra water for sweat, by activity level. */
export const WATER_ACTIVITY_BONUS_ML: Record<ActivityLevel, number> = {
  sedentary: 0,
  light: 250,
  moderate: 500,
  very: 750,
  extreme: 1000,
};
export const WATER_MIN_ML = 1500;
export const WATER_MAX_ML = 4500;

export const ADULT_AGE = 18;

export type BmrFormula = 'mifflin-st-jeor' | 'katch-mcardle';

export type TargetNote =
  /** Under 18: maintenance calories only, whatever the goal. */
  | 'teen-maintenance'
  /** The chosen weight-loss pace was more than 1% of body weight a week, so it was reduced. */
  | 'loss-capped'
  /** The target was raised to the daily minimum (1,200 / 1,500 kcal). */
  | 'calorie-floor'
  /** Protein was capped at 35% of calories. */
  | 'protein-capped';

export type NutritionTargets = {
  bmr: number;
  bmrFormula: BmrFormula;
  activityFactor: number;
  tdee: number;
  /** Goal actually used (teens are always "maintain"). */
  effectiveGoal: Goal;
  /** Change from TDEE the user asked for (kcal/day), before safety rules. */
  requestedAdjustment: number;
  /** Change from TDEE in the final target (kcal/day). */
  adjustment: number;
  calories: number;
  proteinG: number;
  proteinGPerKg: number;
  fatG: number;
  carbsG: number;
  fibreG: number;
  waterMl: number;
  notes: TargetNote[];
};

/** Mifflin-St Jeor resting energy (kcal/day). */
export function mifflinStJeor(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

/** Katch-McArdle resting energy (kcal/day), based on lean body mass. */
export function katchMcArdle(weightKg: number, bodyFatPct: number): number {
  const leanMassKg = weightKg * (1 - bodyFatPct / 100);
  return 370 + 21.6 * leanMassKg;
}

export function calculateBmr(input: NutritionInput): { bmr: number; formula: BmrFormula } {
  if (input.bodyFatPct !== undefined && input.bodyFatPct > 0) {
    return { bmr: katchMcArdle(input.weightKg, input.bodyFatPct), formula: 'katch-mcardle' };
  }
  return {
    bmr: mifflinStJeor(input.sex, input.weightKg, input.heightCm, input.age),
    formula: 'mifflin-st-jeor',
  };
}

/** Largest safe daily deficit: about 1% of body weight per week. */
export function maxDailyDeficit(weightKg: number): number {
  return (weightKg * MAX_WEEKLY_LOSS_SHARE * KCAL_PER_KG_BODY_WEIGHT) / 7;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function calculateTargets(input: NutritionInput): NutritionTargets {
  const notes: TargetNote[] = [];
  const { bmr, formula } = calculateBmr(input);
  const activityFactor = ACTIVITY_FACTORS[input.activity];
  const tdee = bmr * activityFactor;

  // Teens are still growing: maintenance only, no deficit or surplus.
  const isTeen = input.age < ADULT_AGE;
  const effectiveGoal: Goal = isTeen ? 'maintain' : input.goal;
  if (isTeen && input.goal !== 'maintain') notes.push('teen-maintenance');

  const pace: Pace = input.pace ?? 'moderate';
  const requestedAdjustment = input.goal === 'maintain' ? 0 : GOAL_ADJUSTMENTS[input.goal][pace];

  let adjustment = effectiveGoal === 'maintain' ? 0 : requestedAdjustment;
  if (effectiveGoal === 'lose') {
    const cap = maxDailyDeficit(input.weightKg);
    if (-adjustment > cap) {
      adjustment = -cap;
      notes.push('loss-capped');
    }
  }

  let calories = tdee + adjustment;
  const floor = CALORIE_FLOOR[input.sex];
  if (calories < floor) {
    calories = floor;
    notes.push('calorie-floor');
  }
  calories = roundTo(calories, 10);

  // Protein from body weight, capped so the rest of the diet still fits.
  const proteinGPerKg = PROTEIN_G_PER_KG[effectiveGoal];
  let proteinG = proteinGPerKg * input.weightKg;
  const proteinCap = (calories * MAX_PROTEIN_SHARE) / 4;
  if (proteinG > proteinCap) {
    proteinG = proteinCap;
    notes.push('protein-capped');
  }
  proteinG = Math.round(proteinG);

  const fatG = Math.round((calories * FAT_SHARE[effectiveGoal]) / 9);
  const carbsG = Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));
  const fibreG = Math.round((calories / 1000) * FIBRE_G_PER_1000_KCAL);

  const water = input.weightKg * WATER_ML_PER_KG + WATER_ACTIVITY_BONUS_ML[input.activity];
  const waterMl = roundTo(Math.min(WATER_MAX_ML, Math.max(WATER_MIN_ML, water)), 100);

  return {
    bmr: Math.round(bmr),
    bmrFormula: formula,
    activityFactor,
    tdee: Math.round(tdee),
    effectiveGoal,
    requestedAdjustment,
    adjustment: calories - Math.round(tdee),
    calories,
    proteinG,
    proteinGPerKg,
    fatG,
    carbsG,
    fibreG,
    waterMl,
    notes,
  };
}

const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  sedentary: 'mostly sitting',
  light: 'lightly active',
  moderate: 'moderately active',
  very: 'very active',
  extreme: 'extremely active',
};

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** Plain-language explanation of how the targets were worked out, one paragraph per item. */
export function explainTargets(input: NutritionInput, t: NutritionTargets): string[] {
  const lines: string[] = [];

  lines.push(
    t.bmrFormula === 'katch-mcardle'
      ? `Your body burns about ${fmt(t.bmr)} kcal a day at rest. We worked this out from your lean body mass (your weight minus your ${input.bodyFatPct}% body fat), using the Katch-McArdle formula.`
      : `Your body burns about ${fmt(t.bmr)} kcal a day at rest. We worked this out from your age, sex, height and weight, using the Mifflin-St Jeor formula.`,
  );

  lines.push(
    `Because you're ${ACTIVITY_LABEL[input.activity]}, we multiply that by ${t.activityFactor}, so you burn about ${fmt(t.tdee)} kcal on a normal day.`,
  );

  if (t.notes.includes('teen-maintenance')) {
    lines.push(
      "Because you're under 18 and still growing, we've set your calories to maintenance, with no deficit or surplus. Talk to a parent or doctor before trying to change your weight.",
    );
  } else if (t.effectiveGoal === 'maintain') {
    lines.push('To maintain your weight, your target is the same as what you burn.');
  } else if (t.effectiveGoal === 'lose') {
    // With the calorie floor applied there may be little or no deficit left.
    if (t.adjustment < 0) lines.push(`To lose weight, we take about ${fmt(-t.adjustment)} kcal a day off that.`);
  } else {
    lines.push(
      `To ${t.effectiveGoal === 'bulk' ? 'build muscle' : 'gain weight'}, we add about ${fmt(t.adjustment)} kcal a day.`,
    );
  }

  if (t.notes.includes('loss-capped')) {
    lines.push(
      'We slowed your pace a little so you lose no more than about 1% of your body weight a week, which is safer and easier to keep up.',
    );
  }
  if (t.notes.includes('calorie-floor')) {
    lines.push(
      `We never go below ${fmt(CALORIE_FLOOR[input.sex])} kcal a day, so your target was raised to that minimum.`,
    );
  }

  lines.push(
    t.notes.includes('protein-capped')
      ? `Protein is set to ${t.proteinG} g, capped at about a third of your calories so there's room for other foods.`
      : `Protein is ${t.proteinGPerKg} g per kg of body weight${t.effectiveGoal === 'bulk' ? ', extra for building muscle' : t.effectiveGoal === 'lose' ? ', a bit higher to protect your muscles while you lose fat' : ''}.`,
  );
  lines.push(
    `About ${Math.round(FAT_SHARE[t.effectiveGoal] * 100)}% of calories come from fat, and carbs make up the rest. Fibre is ${FIBRE_G_PER_1000_KCAL} g per 1,000 kcal, and water is based on your weight and activity.`,
  );

  return lines;
}
