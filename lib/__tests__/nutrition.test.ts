import type { ActivityLevel, Goal, Pace, Sex } from '@/lib/profile';
import {
  calculateBmr,
  calculateTargets,
  explainTargets,
  katchMcArdle,
  maxDailyDeficit,
  mifflinStJeor,
  type NutritionInput,
} from '@/lib/nutrition';

/** A 30-year-old man, 180 cm, 80 kg, moderately active, maintaining. */
const man: NutritionInput = {
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'maintain',
};

/** A 25-year-old woman, 165 cm, 60 kg, lightly active, losing weight. */
const woman: NutritionInput = {
  sex: 'female',
  age: 25,
  heightCm: 165,
  weightKg: 60,
  activity: 'light',
  goal: 'lose',
  pace: 'moderate',
};

describe('BMR formulas', () => {
  it('Mifflin-St Jeor for men: 10w + 6.25h - 5a + 5', () => {
    expect(mifflinStJeor('male', 80, 180, 30)).toBe(1780);
  });

  it('Mifflin-St Jeor for women: 10w + 6.25h - 5a - 161', () => {
    expect(mifflinStJeor('female', 60, 165, 25)).toBeCloseTo(1345.25);
  });

  it('Katch-McArdle: 370 + 21.6 x lean mass', () => {
    // 80 kg at 20% body fat = 64 kg lean mass
    expect(katchMcArdle(80, 20)).toBeCloseTo(1752.4);
  });

  it('uses Mifflin-St Jeor when body fat is unknown', () => {
    expect(calculateBmr(man).formula).toBe('mifflin-st-jeor');
  });

  it('uses Katch-McArdle when body fat % is given', () => {
    const result = calculateBmr({ ...man, bodyFatPct: 20 });
    expect(result.formula).toBe('katch-mcardle');
    expect(result.bmr).toBeCloseTo(1752.4);
  });
});

describe('TDEE and activity factors', () => {
  it.each<[ActivityLevel, number]>([
    ['sedentary', 1.2],
    ['light', 1.375],
    ['moderate', 1.55],
    ['very', 1.725],
    ['extreme', 1.9],
  ])('%s multiplies BMR by %d', (activity, factor) => {
    const t = calculateTargets({ ...man, activity });
    expect(t.activityFactor).toBe(factor);
    expect(t.tdee).toBe(Math.round(1780 * factor));
  });
});

describe('maintain', () => {
  const t = calculateTargets(man);

  it('targets TDEE, rounded to 10 kcal', () => {
    expect(t.tdee).toBe(2759);
    expect(t.calories).toBe(2760);
    expect(t.requestedAdjustment).toBe(0);
  });

  it('sets 1.2 g/kg protein, 30% fat, carbs for the rest', () => {
    expect(t.proteinG).toBe(96); // 1.2 x 80
    expect(t.fatG).toBe(92); // 2760 x 30% / 9
    expect(t.carbsG).toBe(387); // (2760 - 96x4 - 92x9) / 4
  });

  it('sets fibre at 14 g per 1,000 kcal and water from weight + activity', () => {
    expect(t.fibreG).toBe(39); // 2.76 x 14
    expect(t.waterMl).toBe(3300); // 80 x 35 + 500
  });

  it('has no safety notes', () => {
    expect(t.notes).toEqual([]);
  });
});

describe('lose', () => {
  it.each<[Pace, number]>([
    ['slow', -250],
    ['moderate', -500],
  ])('%s pace subtracts %d kcal', (pace, adjustment) => {
    const t = calculateTargets({ ...man, goal: 'lose', pace });
    expect(t.calories).toBe(Math.round((2759.0 + adjustment) / 10) * 10);
    expect(t.notes).not.toContain('loss-capped');
  });

  it('fast pace subtracts 750 kcal when that is under 1% of body weight a week', () => {
    // 80 kg -> max deficit 880 kcal/day, so 750 is allowed
    const t = calculateTargets({ ...man, goal: 'lose', pace: 'fast' });
    expect(t.requestedAdjustment).toBe(-750);
    expect(t.calories).toBe(2010);
    expect(t.notes).not.toContain('loss-capped');
  });

  it('works through a normal case', () => {
    const t = calculateTargets(woman);
    expect(t.bmr).toBe(1345);
    expect(t.tdee).toBe(1850);
    expect(t.calories).toBe(1350); // 1849.7 - 500
    expect(t.adjustment).toBe(-500);
  });

  it('uses 2.0 g/kg protein, capped at 35% of calories', () => {
    const t = calculateTargets(woman);
    // 2.0 x 60 = 120 g, but 35% of 1350 kcal = 118 g
    expect(t.proteinG).toBe(118);
    expect(t.notes).toContain('protein-capped');
  });

  it('does not cap protein when it fits', () => {
    const t = calculateTargets({ ...man, goal: 'lose', pace: 'slow' });
    expect(t.proteinG).toBe(160); // 2.0 x 80
    expect(t.notes).not.toContain('protein-capped');
  });
});

describe('safety rules', () => {
  it('limits weight loss to about 1% of body weight a week', () => {
    expect(maxDailyDeficit(60)).toBeCloseTo(660); // 0.6 kg x 7700 / 7
    // 60 kg woman wants -750; capped at -660. 1849.7 - 660 = 1189.7, then the floor applies.
    const t = calculateTargets({ ...woman, pace: 'fast' });
    expect(t.notes).toContain('loss-capped');
  });

  it('caps the deficit without hitting the floor for a heavier person', () => {
    // 70 kg, sedentary, fast: cap = 770 > 750, so not capped. Use 65 kg: cap 715.
    const t = calculateTargets({ ...man, weightKg: 65, goal: 'lose', pace: 'fast' });
    expect(t.notes).toContain('loss-capped');
    expect(t.adjustment).toBeCloseTo(-715, -1);
    expect(t.notes).not.toContain('calorie-floor');
  });

  it('never goes below 1,200 kcal for women', () => {
    const t = calculateTargets({ ...woman, pace: 'fast' });
    expect(t.calories).toBe(1200);
    expect(t.notes).toContain('calorie-floor');
  });

  it('never goes below 1,500 kcal for men', () => {
    const t = calculateTargets({
      sex: 'male',
      age: 60,
      heightCm: 160,
      weightKg: 50,
      activity: 'sedentary',
      goal: 'lose',
      pace: 'fast',
    });
    expect(t.calories).toBe(1500);
    expect(t.notes).toContain('calorie-floor');
  });

  it.each<Goal>(['lose', 'gain', 'bulk'])('gives teens maintenance calories when the goal is %s', (goal) => {
    const teen: NutritionInput = {
      sex: 'female',
      age: 15,
      heightCm: 160,
      weightKg: 55,
      activity: 'moderate',
      goal,
      pace: 'fast',
    };
    const t = calculateTargets(teen);
    expect(t.effectiveGoal).toBe('maintain');
    expect(t.calories).toBe(Math.round(t.tdee / 10) * 10);
    expect(t.notes).toContain('teen-maintenance');
    expect(t.proteinG).toBe(66); // maintenance protein: 1.2 x 55
  });

  it('treats 18-year-olds as adults', () => {
    const t = calculateTargets({ ...woman, age: 18 });
    expect(t.effectiveGoal).toBe('lose');
    expect(t.notes).not.toContain('teen-maintenance');
  });
});

describe('gain and bulk', () => {
  it.each<[Pace, number]>([
    ['slow', 250],
    ['moderate', 400],
    ['fast', 500],
  ])('gain at %s pace adds %d kcal', (pace, add) => {
    const t = calculateTargets({ ...man, goal: 'gain', pace });
    expect(t.calories).toBe(Math.round((2759 + add) / 10) * 10);
    expect(t.proteinGPerKg).toBe(1.6);
  });

  it.each<[Pace, number]>([
    ['slow', 300],
    ['moderate', 400],
    ['fast', 500],
  ])('bulk at %s pace adds %d kcal', (pace, add) => {
    const t = calculateTargets({ ...man, goal: 'bulk', pace });
    expect(t.requestedAdjustment).toBe(add);
  });

  it('gives bulking the highest protein and 25% fat', () => {
    const t = calculateTargets({
      sex: 'male',
      age: 25,
      heightCm: 175,
      weightKg: 70,
      activity: 'very',
      goal: 'bulk',
      pace: 'fast',
    });
    expect(t.calories).toBe(3390); // 1673.75 x 1.725 + 500
    expect(t.proteinG).toBe(154); // 2.2 x 70
    expect(t.fatG).toBe(94); // 3390 x 25% / 9
    expect(t.carbsG).toBe(482);
  });

  it('defaults to moderate pace if none was saved', () => {
    const t = calculateTargets({ ...man, goal: 'gain', pace: undefined });
    expect(t.requestedAdjustment).toBe(400);
  });
});

describe('water', () => {
  it('rounds to the nearest 100 ml', () => {
    expect(calculateTargets(woman).waterMl).toBe(2400); // 60 x 35 + 250 = 2350
  });

  it('is at least 1.5 L', () => {
    const t = calculateTargets({ ...woman, weightKg: 40, activity: 'sedentary' });
    expect(t.waterMl).toBe(1500);
  });

  it('is at most 4.5 L', () => {
    const t = calculateTargets({ ...man, weightKg: 130, activity: 'extreme' });
    expect(t.waterMl).toBe(4500);
  });
});

describe('every combination', () => {
  const sexes: Sex[] = ['male', 'female'];
  const goals: Goal[] = ['lose', 'maintain', 'gain', 'bulk'];
  const paces: Pace[] = ['slow', 'moderate', 'fast'];
  const activities: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'very', 'extreme'];
  const bodies = [
    { age: 13, heightCm: 140, weightKg: 35 },
    { age: 17, heightCm: 170, weightKg: 65 },
    { age: 22, heightCm: 150, weightKg: 45 },
    { age: 40, heightCm: 175, weightKg: 95 },
    { age: 75, heightCm: 160, weightKg: 130, bodyFatPct: 45 },
  ];

  const cases: NutritionInput[] = [];
  for (const sex of sexes)
    for (const goal of goals)
      for (const pace of paces)
        for (const activity of activities)
          for (const body of bodies) cases.push({ sex, goal, pace, activity, ...body });

  it('respects all the safety rules', () => {
    for (const input of cases) {
      const t = calculateTargets(input);
      const label = JSON.stringify(input);

      // Calorie floor
      expect([label, t.calories >= (input.sex === 'male' ? 1500 : 1200)]).toEqual([label, true]);
      // Never more than ~1% of body weight a week (allow 10 kcal for rounding)
      if (t.adjustment < 0) {
        expect([label, -t.adjustment <= maxDailyDeficit(input.weightKg) + 10]).toEqual([label, true]);
      }
      // Teens: maintenance or the floor, never a deficit or surplus
      if (input.age < 18) expect([label, Math.abs(t.calories - t.tdee) <= 5 || t.notes.includes('calorie-floor')]).toEqual([label, true]);
    }
  });

  it('macros add up to the calorie target', () => {
    for (const input of cases) {
      const t = calculateTargets(input);
      const kcal = t.proteinG * 4 + t.fatG * 9 + t.carbsG * 4;
      expect(Math.abs(kcal - t.calories)).toBeLessThanOrEqual(10);
      expect(t.carbsG).toBeGreaterThan(0);
      expect(t.fatG / 9).toBeGreaterThan(0);
    }
  });
});

describe('explainTargets', () => {
  it('names the formula used', () => {
    expect(explainTargets(man, calculateTargets(man)).join(' ')).toContain('Mifflin-St Jeor');
    const withFat = { ...man, bodyFatPct: 20 };
    expect(explainTargets(withFat, calculateTargets(withFat)).join(' ')).toContain('Katch-McArdle');
  });

  it('explains the teen rule', () => {
    const teen = { ...woman, age: 15 };
    expect(explainTargets(teen, calculateTargets(teen)).join(' ')).toContain('under 18');
  });

  it('explains the floor and never mentions a negative number', () => {
    const input: NutritionInput = {
      sex: 'male',
      age: 60,
      heightCm: 160,
      weightKg: 50,
      activity: 'sedentary',
      goal: 'lose',
      pace: 'fast',
    };
    const text = explainTargets(input, calculateTargets(input)).join(' ');
    expect(text).toContain('1,500');
    expect(text).not.toMatch(/-\d/);
  });
});
