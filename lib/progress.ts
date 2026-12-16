/**
 * Progress tab maths: weight ranges, streaks, weekly averages, target changes and the
 * "losing too fast" check. Pure functions only (unit-tested in lib/__tests__/progress.test.ts).
 */
import { localDayKey } from '@/lib/meals';
import type { NutritionTargets } from '@/lib/nutrition';
import type { Goal } from '@/lib/profile';

export type WeightEntry = { day: string; weightKg: number };
export type DayIntake = { day: string; calories: number; proteinG: number };
export type Range = '1m' | '3m' | 'all';

/** A weight change bigger than this (kg) since targets were last worked out triggers a recalculation. */
export const RECALC_KG = 2;
/** Losing more than this share of body weight per week, two weeks running, is too fast. */
export const FAST_LOSS_SHARE = 0.01;

const KG_PER_LB = 0.45359237;
export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;

export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

/** Weigh-ins in the chosen range, oldest first. */
export function weightsInRange(entries: WeightEntry[], range: Range, today: Date): WeightEntry[] {
  const sorted = [...entries].sort((a, b) => a.day.localeCompare(b.day));
  if (range === 'all') return sorted;
  const from = localDayKey(addDays(today, range === '1m' ? -30 : -91));
  return sorted.filter((e) => e.day >= from);
}

/**
 * Days in a row with at least one meal logged, ending today. If nothing is logged today yet, the
 * streak still counts up to yesterday (the day isn't over).
 */
export function loggingStreak(loggedDays: Iterable<string>, today: Date): number {
  const set = new Set(loggedDays);
  let d = set.has(localDayKey(today)) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(localDayKey(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export type WeekAverage = { weekStart: string; label: string; calories: number; proteinG: number; loggedDays: number };

/** Monday of the week containing `date`. */
export function weekStart(date: Date): Date {
  const offset = (date.getDay() + 6) % 7;
  return addDays(date, -offset);
}

/** Average daily calories and protein for each of the last `weeks` weeks (Monday to Sunday), oldest first. Only days with meals count. */
export function weeklyAverages(intake: DayIntake[], weeks: number, today: Date): WeekAverage[] {
  const byDay = new Map<string, DayIntake>();
  for (const i of intake) {
    const prev = byDay.get(i.day);
    byDay.set(i.day, prev ? { day: i.day, calories: prev.calories + i.calories, proteinG: prev.proteinG + i.proteinG } : i);
  }
  const thisWeek = weekStart(today);
  const out: WeekAverage[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(thisWeek, -7 * w);
    let cal = 0;
    let pro = 0;
    let n = 0;
    for (let d = 0; d < 7; d++) {
      const hit = byDay.get(localDayKey(addDays(start, d)));
      if (hit && hit.calories > 0) {
        cal += hit.calories;
        pro += hit.proteinG;
        n++;
      }
    }
    out.push({
      weekStart: localDayKey(start),
      label: `${start.getDate()}/${start.getMonth() + 1}`,
      calories: n ? Math.round(cal / n) : 0,
      proteinG: n ? Math.round(pro / n) : 0,
      loggedDays: n,
    });
  }
  return out;
}

export function needsRecalculation(targetsWeightKg: number, newWeightKg: number): boolean {
  return Math.abs(newWeightKg - targetsWeightKg) > RECALC_KG;
}

export type TargetChange = { label: string; before: number; after: number; unit: string };

/** What changed between two sets of targets (only the numbers that moved). */
export function targetChanges(before: NutritionTargets, after: NutritionTargets): TargetChange[] {
  const rows: [string, keyof NutritionTargets, string][] = [
    ['Calories', 'calories', 'kcal'],
    ['Protein', 'proteinG', 'g'],
    ['Carbs', 'carbsG', 'g'],
    ['Fat', 'fatG', 'g'],
    ['Fibre', 'fibreG', 'g'],
    ['Water', 'waterMl', 'ml'],
  ];
  return rows
    .map(([label, key, unit]) => ({ label, before: Number(before[key]), after: Number(after[key]), unit }))
    .filter((c) => Number.isFinite(c.before) && Number.isFinite(c.after) && Math.round(c.before) !== Math.round(c.after));
}

/** The weigh-in closest to `target`, if one is within `maxDays`. */
function nearest(entries: WeightEntry[], target: Date, maxDays: number): WeightEntry | null {
  let best: WeightEntry | null = null;
  let bestGap = Infinity;
  for (const e of entries) {
    const gap = Math.abs(parseDay(e.day).getTime() - target.getTime()) / 86_400_000;
    if (gap <= maxDays && gap < bestGap) {
      best = e;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * For weight-loss goals: true if the user lost more than ~1% of body weight per week in each of the
 * last two weeks. Needs weigh-ins near today, a week ago and two weeks ago (within 3 days each).
 */
export function losingTooFast(entries: WeightEntry[], goal: Goal, today: Date): { tooFast: boolean; weeklyKg?: number } {
  if (goal !== 'lose' || entries.length < 3) return { tooFast: false };
  const now = nearest(entries, today, 3);
  const week = nearest(entries, addDays(today, -7), 3);
  const fortnight = nearest(entries, addDays(today, -14), 3);
  if (!now || !week || !fortnight || now.day === week.day || week.day === fortnight.day) return { tooFast: false };
  const perWeek = (a: WeightEntry, b: WeightEntry) => {
    const days = (parseDay(b.day).getTime() - parseDay(a.day).getTime()) / 86_400_000;
    return ((a.weightKg - b.weightKg) / days) * 7;
  };
  const first = perWeek(fortnight, week);
  const second = perWeek(week, now);
  const tooFast = first > fortnight.weightKg * FAST_LOSS_SHARE && second > week.weightKg * FAST_LOSS_SHARE;
  return { tooFast, weeklyKg: Math.round(((first + second) / 2) * 10) / 10 };
}

/** Lowest healthy BMI for adults; goal weights below it aren't accepted. */
export const MIN_GOAL_BMI = 18.5;

/** A kind reason a goal weight can't be used, or null if it's fine. */
export function goalWeightProblem(goalKg: number, heightCm: number, age: number): string | null {
  if (age < 18) return 'Weight goals are turned off for under-18s. Talk to a parent or doctor about a healthy weight for you.';
  const minKg = MIN_GOAL_BMI * (heightCm / 100) ** 2;
  if (goalKg < minKg) {
    return `That's below the healthy range for your height. Please choose ${Math.ceil(minKg)} kg or more, or talk to a doctor about the right goal for you.`;
  }
  return null;
}
