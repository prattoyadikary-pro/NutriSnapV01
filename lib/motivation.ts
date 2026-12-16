/**
 * Healthy motivation: streaks with a weekly rest day, a balance-based health score, XP and levels,
 * achievements and the weekly recap. Pure functions only (tested in lib/__tests__/motivation.test.ts).
 *
 * Ground rules (see docs/motivation.md):
 * - Streaks count days you logged anything, never whether you hit a calorie number.
 * - Nothing rewards eating less: calories are not part of the score, XP or any badge.
 * - Missing a day is normal. Each week has one free rest day, and nothing is ever "lost" in the wording.
 */
import { localDayKey } from '@/lib/meals';
import { parseDay, weekStart } from '@/lib/progress';

/** One day of the user's history (from the motivation_stats RPC, or worked out on the phone for today). */
export type DaySummary = {
  day: string;
  meals: number;
  scanMeals: number;
  planMeals: number;
  calories: number;
  proteinG: number;
  fibreG: number;
  /** Different foods eaten that day. */
  foods: number;
  glasses: number;
};

export type BalanceTargets = { proteinG: number; fibreG: number; waterGlasses: number };

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
const weekKey = (date: Date) => localDayKey(weekStart(date));

/** A day counts for the streak if anything was logged: a meal or a glass of water. */
export const isLogged = (d: Pick<DaySummary, 'meals' | 'glasses'> | undefined) => !!d && (d.meals > 0 || d.glasses > 0);

// ---------------------------------------------------------------------------
// Streak with one free rest day per week (Monday to Sunday)
// ---------------------------------------------------------------------------

export type Streak = {
  /** Days logged in the current run (rest days keep it going but don't add to it). */
  days: number;
  /** Rest days used inside the current run, newest first. */
  restDays: string[];
  loggedToday: boolean;
  /** This week's rest day is still free. */
  restAvailable: boolean;
};

/**
 * Current streak. Today never counts against it (the day isn't over). Going back from yesterday,
 * a missed day is covered by that week's rest day if it's still free; a second missed day in the
 * same week ends the run. A rest day only counts if a logged day comes before it.
 */
export function currentStreak(loggedDays: Iterable<string>, today: Date): Streak {
  const logged = new Set(loggedDays);
  const loggedToday = logged.has(localDayKey(today));
  const usedRest = new Map<string, string>(); // week → day
  const confirmedRest: string[] = [];
  let pending: { day: string; week: string } | null = null;
  let days = loggedToday ? 1 : 0;

  for (let d = addDays(today, -1), i = 0; i < 800; d = addDays(d, -1), i++) {
    const key = localDayKey(d);
    if (logged.has(key)) {
      days++;
      if (pending) {
        confirmedRest.push(pending.day);
        pending = null;
      }
      continue;
    }
    const week = weekKey(d);
    if (pending || usedRest.has(week)) break; // two misses in a row, or this week's rest day is used
    pending = { day: key, week };
    usedRest.set(week, key);
  }

  // Free this week unless a confirmed rest day falls in it.
  const thisWeek = weekKey(today);
  const restAvailable = !confirmedRest.some((r) => weekKey(parseDay(r)) === thisWeek);
  return { days, restDays: confirmedRest, loggedToday, restAvailable };
}

/** Longest streak ever, with the same rest-day rule. */
export function bestStreak(loggedDays: Iterable<string>): number {
  const sorted = [...new Set(loggedDays)].sort();
  if (sorted.length === 0) return 0;
  const logged = new Set(sorted);
  let best = 0;
  let run = 0;
  let restWeek: string | null = null;
  let pendingRest = false;
  const end = parseDay(sorted[sorted.length - 1]);
  for (let d = parseDay(sorted[0]); d <= end; d = addDays(d, 1)) {
    if (logged.has(localDayKey(d))) {
      run++;
      pendingRest = false;
      best = Math.max(best, run);
      continue;
    }
    const week = weekKey(d);
    if (!pendingRest && restWeek !== week && run > 0) {
      pendingRest = true;
      restWeek = week;
    } else {
      run = 0;
      pendingRest = false;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Health score: balance, never restriction
// ---------------------------------------------------------------------------

export const SCORE_WEIGHTS = { protein: 30, fibre: 25, water: 25, variety: 20 } as const;
/** Different foods in a day that earn the full variety points. */
export const VARIETY_GOAL = 6;

export type ScorePart = keyof typeof SCORE_WEIGHTS;
export type HealthScore = {
  score: number;
  parts: Record<ScorePart, { points: number; max: number; share: number }>;
  /** Kind suggestions for the parts with the most room to grow (at most 2). */
  tips: ScorePart[];
};

/**
 * Daily health score (0–100) from protein, fibre, water and variety, each capped at its target.
 * Calories are deliberately not part of it, so eating less never raises the score.
 * Returns null when nothing is logged yet (no score is better than a discouraging 0).
 */
export function healthScore(
  day: Pick<DaySummary, 'proteinG' | 'fibreG' | 'glasses' | 'foods' | 'meals'>,
  targets: BalanceTargets,
): HealthScore | null {
  if (day.meals === 0 && day.glasses === 0) return null;
  const share = (v: number, t: number) => (t > 0 ? Math.max(0, Math.min(1, v / t)) : 0);
  const shares: Record<ScorePart, number> = {
    protein: share(day.proteinG, targets.proteinG),
    fibre: share(day.fibreG, targets.fibreG),
    water: share(day.glasses, targets.waterGlasses),
    variety: share(day.foods, VARIETY_GOAL),
  };
  const parts = Object.fromEntries(
    (Object.keys(SCORE_WEIGHTS) as ScorePart[]).map((k) => [k, { points: Math.round(shares[k] * SCORE_WEIGHTS[k]), max: SCORE_WEIGHTS[k], share: shares[k] }]),
  ) as HealthScore['parts'];
  const score = Math.round((Object.keys(SCORE_WEIGHTS) as ScorePart[]).reduce((sum, k) => sum + shares[k] * SCORE_WEIGHTS[k], 0));
  const tips = (Object.keys(SCORE_WEIGHTS) as ScorePart[])
    .filter((k) => shares[k] < 0.9)
    .sort((a, b) => SCORE_WEIGHTS[b] * (1 - shares[b]) - SCORE_WEIGHTS[a] * (1 - shares[a]))
    .slice(0, 2);
  return { score, parts, tips };
}

/** Friendly label for a score. Every tier is encouraging. */
export function scoreTier(score: number): 'great' | 'good' | 'growing' {
  if (score >= 80) return 'great';
  if (score >= 50) return 'good';
  return 'growing';
}

// ---------------------------------------------------------------------------
// XP and levels
// ---------------------------------------------------------------------------

export const XP = {
  /** First thing logged in a day. */
  dayLogged: 20,
  /** Each meal logged (up to MAX_MEALS a day, so logging is never a grind). */
  meal: 10,
  maxMeals: 5,
  /** Each glass of water, up to the day's water goal. */
  glass: 2,
  /** Extra for each meal logged from a meal plan. */
  planMeal: 15,
  maxPlanMeals: 5,
  achievement: 50,
} as const;

/** XP earned on one day. Based on logging and healthy habits only, never on eating less. */
export function dayXp(d: DaySummary, waterGoalGlasses: number): number {
  if (!isLogged(d)) return 0;
  return (
    XP.dayLogged +
    Math.min(d.meals, XP.maxMeals) * XP.meal +
    Math.min(d.glasses, Math.max(1, waterGoalGlasses)) * XP.glass +
    Math.min(d.planMeals, XP.maxPlanMeals) * XP.planMeal
  );
}

export function totalXp(days: DaySummary[], waterGoalGlasses: number, achievements: number): number {
  return days.reduce((sum, d) => sum + dayXp(d, waterGoalGlasses), 0) + achievements * XP.achievement;
}

/** XP needed to reach a level: 0, 100, 250, 450, 700, 1000, … (each level a little longer). */
export const levelThreshold = (level: number) => 25 * (level - 1) * (level + 2);

export function levelFor(xp: number): { level: number; intoLevel: number; levelSize: number; progress: number } {
  let level = 1;
  while (xp >= levelThreshold(level + 1)) level++;
  const start = levelThreshold(level);
  const size = levelThreshold(level + 1) - start;
  return { level, intoLevel: xp - start, levelSize: size, progress: (xp - start) / size };
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export type AchievementId =
  | 'first_log'
  | 'first_scan'
  | 'streak_3'
  | 'streak_7'
  | 'streak_30'
  | 'protein_5'
  | 'fibre_5'
  | 'water_30'
  | 'water_goal_7'
  | 'variety_25'
  | 'balance_80'
  | 'plan_created'
  | 'plan_day'
  | 'level_5';

export type Achievement = { id: AchievementId; icon: string; tone: 'green' | 'orange' | 'blue' | 'pink' };

/** In display order. Titles and descriptions live in lib/i18n (badge.<id>.title / .text). */
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_log', icon: 'create', tone: 'green' },
  { id: 'first_scan', icon: 'camera', tone: 'green' },
  { id: 'streak_3', icon: 'flame', tone: 'orange' },
  { id: 'streak_7', icon: 'flame', tone: 'orange' },
  { id: 'streak_30', icon: 'trophy', tone: 'orange' },
  { id: 'protein_5', icon: 'barbell', tone: 'blue' },
  { id: 'fibre_5', icon: 'leaf', tone: 'green' },
  { id: 'water_30', icon: 'water', tone: 'blue' },
  { id: 'water_goal_7', icon: 'rainy', tone: 'blue' },
  { id: 'variety_25', icon: 'color-palette', tone: 'pink' },
  { id: 'balance_80', icon: 'ribbon', tone: 'pink' },
  { id: 'plan_created', icon: 'restaurant', tone: 'green' },
  { id: 'plan_day', icon: 'checkmark-done', tone: 'green' },
  { id: 'level_5', icon: 'star', tone: 'orange' },
];

export type MotivationInput = {
  days: DaySummary[];
  distinctFoods: number;
  plansCreated: number;
  targets: BalanceTargets;
  today: Date;
};

/** Days on which a goal was reached (≥ 100% of it). Reaching a protein or fibre goal is about eating enough. */
const daysReaching = (days: DaySummary[], pick: (d: DaySummary) => number, target: number) =>
  target > 0 ? days.filter((d) => pick(d) >= target).length : 0;

/** Every achievement the history earns (whether or not it has been celebrated yet). */
export function earnedAchievements(input: MotivationInput, xpWithoutBadges: number): Set<AchievementId> {
  const { days, targets, today } = input;
  const logged = days.filter(isLogged).map((d) => d.day);
  const streak = Math.max(bestStreak(logged), currentStreak(logged, today).days);
  const glasses = days.reduce((s, d) => s + d.glasses, 0);
  const out = new Set<AchievementId>();
  const add = (id: AchievementId, ok: boolean) => ok && out.add(id);

  add('first_log', days.some((d) => d.meals > 0));
  add('first_scan', days.some((d) => d.scanMeals > 0));
  add('streak_3', streak >= 3);
  add('streak_7', streak >= 7);
  add('streak_30', streak >= 30);
  add('protein_5', daysReaching(days, (d) => d.proteinG, targets.proteinG) >= 5);
  add('fibre_5', daysReaching(days, (d) => d.fibreG, targets.fibreG) >= 5);
  add('water_30', glasses >= 30);
  add('water_goal_7', daysReaching(days, (d) => d.glasses, targets.waterGlasses) >= 7);
  add('variety_25', input.distinctFoods >= 25);
  add('balance_80', days.some((d) => (healthScore(d, targets)?.score ?? 0) >= 80));
  add('plan_created', input.plansCreated > 0);
  add('plan_day', days.some((d) => d.planMeals >= 3));
  // Level 5 counts badges earned so far, without this one.
  add('level_5', levelFor(xpWithoutBadges + out.size * XP.achievement).level >= 5);
  return out;
}

// ---------------------------------------------------------------------------
// Weekly recap
// ---------------------------------------------------------------------------

export type WeekRecap = {
  weekStart: string;
  weekEnd: string;
  daysLogged: number;
  meals: number;
  glasses: number;
  proteinDays: number;
  fibreDays: number;
  waterDays: number;
  /** Average health score over days with something logged (null if none). */
  avgScore: number | null;
  bestScore: number | null;
  xp: number;
  planMeals: number;
  /** The habit that went best this week, for the headline. */
  highlight: 'logging' | 'protein' | 'fibre' | 'water' | 'plan' | 'start';
};

/** Recap of the Monday-to-Sunday week that contains `date`. */
export function weekRecap(days: DaySummary[], date: Date, targets: BalanceTargets): WeekRecap {
  const start = weekStart(date);
  const keys = Array.from({ length: 7 }, (_, i) => localDayKey(addDays(start, i)));
  const set = new Set(keys);
  const week = days.filter((d) => set.has(d.day));
  const logged = week.filter(isLogged);
  const scores = logged.map((d) => healthScore(d, targets)?.score).filter((s): s is number => s !== undefined);
  const proteinDays = daysReaching(week, (d) => d.proteinG, targets.proteinG);
  const fibreDays = daysReaching(week, (d) => d.fibreG, targets.fibreG);
  const waterDays = daysReaching(week, (d) => d.glasses, targets.waterGlasses);
  const planMeals = week.reduce((s, d) => s + d.planMeals, 0);

  const ranked: [WeekRecap['highlight'], number][] = [
    ['logging', logged.length >= 5 ? logged.length : 0],
    ['protein', proteinDays],
    ['water', waterDays],
    ['fibre', fibreDays],
    ['plan', planMeals >= 3 ? 3 : 0],
  ];
  ranked.sort((a, b) => b[1] - a[1]);
  const highlight = logged.length === 0 ? 'start' : ranked[0][1] > 0 ? ranked[0][0] : 'logging';

  return {
    weekStart: keys[0],
    weekEnd: keys[6],
    daysLogged: logged.length,
    meals: week.reduce((s, d) => s + d.meals, 0),
    glasses: week.reduce((s, d) => s + d.glasses, 0),
    proteinDays,
    fibreDays,
    waterDays,
    avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    bestScore: scores.length ? Math.max(...scores) : null,
    xp: week.reduce((s, d) => s + dayXp(d, targets.waterGlasses), 0),
    planMeals,
    highlight,
  };
}
