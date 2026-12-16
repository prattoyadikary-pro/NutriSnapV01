/**
 * Weekly summary: averages, days on target and the most common shortfall over 7 days.
 * Pure functions only (unit-tested).
 */
import type { DayTargets } from '@/lib/insights';
import type { LoggedMeal } from '@/lib/mealRows';
import { localDayKey, sumItems, type Totals } from '@/lib/meals';

export type DaySummary = { day: string; totals: Totals; logged: boolean; onTarget: boolean };

export type Shortfall = 'protein' | 'fibre' | 'calories';

export type WeeklySummary = {
  days: DaySummary[];
  loggedDays: number;
  /** Averages over the days with meals logged (0 when none). */
  avgCalories: number;
  avgProteinG: number;
  daysOnTarget: number;
  /** The nutrient most often below 90% of its target, with how many days. */
  shortfall: { key: Shortfall; days: number } | null;
};

/** Calories within this share of the target count as "on target". */
export const ON_TARGET_RANGE = 0.1;
/** Below this share of the target counts as a shortfall. */
export const SHORT = 0.9;

/** The 7 local day keys ending with `end` (oldest first). */
export function weekDays(end: Date): string[] {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i, 12);
    days.push(localDayKey(d));
  }
  return days;
}

export function summarizeWeek(meals: LoggedMeal[], targets: DayTargets, end: Date): WeeklySummary {
  const days = weekDays(end).map((day): DaySummary => {
    const dayMeals = meals.filter((m) => m.day === day);
    const totals = sumItems(dayMeals.flatMap((m) => m.items));
    const logged = dayMeals.length > 0;
    const onTarget = logged && Math.abs(totals.calories - targets.calories) <= targets.calories * ON_TARGET_RANGE;
    return { day, totals, logged, onTarget };
  });

  const logged = days.filter((d) => d.logged);
  const avg = (pick: (t: Totals) => number) =>
    logged.length ? logged.reduce((s, d) => s + pick(d.totals), 0) / logged.length : 0;

  const counts: Record<Shortfall, number> = { protein: 0, fibre: 0, calories: 0 };
  for (const d of logged) {
    if (d.totals.proteinG < targets.proteinG * SHORT) counts.protein++;
    if (d.totals.fibreG < targets.fibreG * SHORT) counts.fibre++;
    if (d.totals.calories < targets.calories * SHORT) counts.calories++;
  }
  // Ties go to the first in this order.
  const order: Shortfall[] = ['protein', 'fibre', 'calories'];
  const top = order.reduce<Shortfall | null>((best, k) => (counts[k] > 0 && (!best || counts[k] > counts[best]) ? k : best), null);

  return {
    days,
    loggedDays: logged.length,
    avgCalories: Math.round(avg((t) => t.calories)),
    avgProteinG: Math.round(avg((t) => t.proteinG)),
    daysOnTarget: days.filter((d) => d.onTarget).length,
    shortfall: top ? { key: top, days: counts[top] } : null,
  };
}
