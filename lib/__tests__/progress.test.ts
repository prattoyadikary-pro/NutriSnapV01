import { calculateTargets } from '@/lib/nutrition';
import type { Profile } from '@/lib/profile';
import {
  goalWeightProblem,
  kgToLb,
  lbToKg,
  loggingStreak,
  losingTooFast,
  needsRecalculation,
  targetChanges,
  weeklyAverages,
  weightsInRange,
  type WeightEntry,
} from '@/lib/progress';

const today = new Date(2026, 11, 16, 9); // Wednesday

describe('weightsInRange', () => {
  const entries: WeightEntry[] = [
    { day: '2026-12-15', weightKg: 80 },
    { day: '2026-08-01', weightKg: 85 },
    { day: '2026-11-20', weightKg: 81 },
    { day: '2026-10-01', weightKg: 83 },
  ];
  it('filters by range and sorts oldest first', () => {
    expect(weightsInRange(entries, '1m', today).map((e) => e.day)).toEqual(['2026-11-20', '2026-12-15']);
    expect(weightsInRange(entries, '3m', today).map((e) => e.day)).toEqual(['2026-10-01', '2026-11-20', '2026-12-15']);
    expect(weightsInRange(entries, 'all', today)).toHaveLength(4);
  });
});

describe('loggingStreak', () => {
  it('counts days in a row ending today', () => {
    expect(loggingStreak(['2026-12-16', '2026-12-15', '2026-12-14', '2026-12-12'], today)).toBe(3);
  });
  it('still counts up to yesterday when today has nothing yet', () => {
    expect(loggingStreak(['2026-12-15', '2026-12-14'], today)).toBe(2);
  });
  it('is 0 when the last log was before yesterday', () => {
    expect(loggingStreak(['2026-12-13'], today)).toBe(0);
    expect(loggingStreak([], today)).toBe(0);
  });
  it('works across a month boundary', () => {
    expect(loggingStreak(['2026-12-02', '2026-12-01', '2026-11-30'], new Date(2026, 11, 2))).toBe(3);
  });
});

describe('weeklyAverages', () => {
  it('averages logged days per Monday-to-Sunday week', () => {
    const w = weeklyAverages(
      [
        { day: '2026-12-14', calories: 2000, proteinG: 100 }, // Mon this week
        { day: '2026-12-15', calories: 1000, proteinG: 40 },
        { day: '2026-12-15', calories: 600, proteinG: 20 }, // same day, second meal
        { day: '2026-12-13', calories: 1800, proteinG: 90 }, // Sun last week
      ],
      3,
      today,
    );
    expect(w.map((x) => x.weekStart)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(w[2]).toMatchObject({ calories: 1800, proteinG: 80, loggedDays: 2 });
    expect(w[1]).toMatchObject({ calories: 1800, proteinG: 90, loggedDays: 1 });
    expect(w[0]).toMatchObject({ calories: 0, loggedDays: 0 });
  });
});

describe('recalculation', () => {
  const profile: Profile = {
    name: 'A', sex: 'male', age: 30, heightCm: 175, heightUnit: 'cm', weightKg: 90, weightUnit: 'kg',
    activity: 'light', countryCode: 'BD', goal: 'lose', pace: 'moderate', diet: 'nonveg', avoidFoods: '', completedAt: '2026-01-01',
  };
  it('only recalculates for changes over 2 kg', () => {
    expect(needsRecalculation(90, 88.5)).toBe(false);
    expect(needsRecalculation(90, 87.9)).toBe(true);
    expect(needsRecalculation(90, 92.1)).toBe(true);
  });
  it('lists the targets that changed', () => {
    const changes = targetChanges(calculateTargets(profile), calculateTargets({ ...profile, weightKg: 85 }));
    expect(changes.map((c) => c.label)).toEqual(expect.arrayContaining(['Calories', 'Protein']));
    for (const c of changes) expect(c.before).not.toBe(c.after);
    expect(targetChanges(calculateTargets(profile), calculateTargets(profile))).toEqual([]);
  });
});

describe('losingTooFast', () => {
  const logs = (a: number, b: number, c: number): WeightEntry[] => [
    { day: '2026-12-02', weightKg: a },
    { day: '2026-12-09', weightKg: b },
    { day: '2026-12-16', weightKg: c },
  ];
  it('flags more than 1% a week for two weeks on a lose goal', () => {
    expect(losingTooFast(logs(90, 88.8, 87.6), 'lose', today)).toEqual({ tooFast: true, weeklyKg: 1.2 });
  });
  it('does not flag healthy loss, one fast week, or other goals', () => {
    expect(losingTooFast(logs(90, 89.4, 88.8), 'lose', today).tooFast).toBe(false);
    expect(losingTooFast(logs(90, 88.5, 88.2), 'lose', today).tooFast).toBe(false);
    expect(losingTooFast(logs(90, 88.8, 87.6), 'maintain', today).tooFast).toBe(false);
  });
  it('needs weigh-ins near each point', () => {
    expect(losingTooFast([{ day: '2026-12-16', weightKg: 80 }, { day: '2026-12-15', weightKg: 81 }, { day: '2026-12-14', weightKg: 82 }], 'lose', today).tooFast).toBe(false);
  });
});

it('converts pounds', () => {
  expect(Math.round(kgToLb(100) * 10) / 10).toBe(220.5);
  expect(Math.round(lbToKg(220.462) * 10) / 10).toBe(100);
});

describe('goalWeightProblem', () => {

  it('accepts healthy goals and refuses underweight ones', () => {
    expect(goalWeightProblem(65, 175, 30)).toBeNull();
    expect(goalWeightProblem(56, 175, 30)).toMatch(/57 kg or more/);
  });
  it('turns weight goals off for under-18s', () => {
    expect(goalWeightProblem(60, 170, 16)).toMatch(/under-18s/);
  });
});
