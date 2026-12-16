/**
 * Reminder settings and the planner that turns them into dated local notifications.
 * Pure (tested in lib/__tests__/reminderPlan.test.ts); scheduling itself is in lib/notify.ts.
 *
 * iOS keeps at most 64 pending local notifications per app, so we schedule a rolling window
 * (the next few days, capped) and plan again whenever the app opens or something changes.
 */
import { localDayKey } from '@/lib/meals';

/** Minutes after midnight, 0–1439. */
export type Minutes = number;
/** 0 = Sunday … 6 = Saturday (JavaScript getDay). */
export type Weekday = number;

export type TimedReminder = { enabled: boolean; time: Minutes; days: Weekday[] };

export type ReminderSettings = {
  version: 1;
  /** ISO time of the last change, to pick the newest copy between phone and server. */
  updatedAt: string;
  meals: { breakfast: TimedReminder; lunch: TimedReminder; dinner: TimedReminder };
  /** Up to 2 snack reminders. */
  snacks: TimedReminder[];
  water: { enabled: boolean; everyMinutes: number; start: Minutes; end: Minutes; days: Weekday[] };
  sleep: { enabled: boolean; bedtime: Minutes; windDownMinutes: number; wakeEnabled: boolean; wake: Minutes; days: Weekday[] };
  /** No reminders in this window. With useSleepTimes it runs from bedtime to wake-up. */
  quiet: { enabled: boolean; useSleepTimes: boolean; start: Minutes; end: Minutes };
  smart: { skipLoggedMeals: boolean; skipWaterWhenGoalMet: boolean };
};

export const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
export const WATER_INTERVALS = [30, 45, 60, 90, 120, 180] as const;
export const MAX_SNACKS = 2;
/** Leave room under iOS's 64 for the weigh-in reminder and a test reminder. */
export const MAX_SCHEDULED = 60;
export const WINDOW_DAYS = 3;

export const hm = (h: number, m = 0): Minutes => h * 60 + m;

export function defaultReminderSettings(): ReminderSettings {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    meals: {
      breakfast: { enabled: true, time: hm(8, 30), days: [...ALL_DAYS] },
      lunch: { enabled: true, time: hm(13, 30), days: [...ALL_DAYS] },
      dinner: { enabled: true, time: hm(20, 30), days: [...ALL_DAYS] },
    },
    snacks: [
      { enabled: false, time: hm(11, 0), days: [...ALL_DAYS] },
      { enabled: false, time: hm(16, 30), days: [...ALL_DAYS] },
    ],
    water: { enabled: true, everyMinutes: 90, start: hm(9), end: hm(21), days: [...ALL_DAYS] },
    sleep: { enabled: false, bedtime: hm(22, 30), windDownMinutes: 30, wakeEnabled: false, wake: hm(7), days: [...ALL_DAYS] },
    quiet: { enabled: true, useSleepTimes: true, start: hm(22, 30), end: hm(7) },
    smart: { skipLoggedMeals: true, skipWaterWhenGoalMet: true },
  };
}

// ---------------------------------------------------------------------------
// Reading settings safely (they may come from an older app version or the server)
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const minutes = (v: unknown, d: Minutes) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1439, Math.round(v))) : d);
const days = (v: unknown, d: Weekday[]) => {
  if (!Array.isArray(v)) return d;
  const out = [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
  return out;
};
const timed = (v: unknown, d: TimedReminder): TimedReminder =>
  isObj(v) ? { enabled: bool(v.enabled, d.enabled), time: minutes(v.time, d.time), days: days(v.days, d.days) } : d;

/** Turn anything (stored JSON, server data) into valid settings, filling gaps with defaults. */
export function normalizeSettings(raw: unknown): ReminderSettings {
  const d = defaultReminderSettings();
  if (!isObj(raw)) return d;
  const meals = isObj(raw.meals) ? raw.meals : {};
  const water = isObj(raw.water) ? raw.water : {};
  const sleep = isObj(raw.sleep) ? raw.sleep : {};
  const quiet = isObj(raw.quiet) ? raw.quiet : {};
  const smart = isObj(raw.smart) ? raw.smart : {};
  const every = typeof water.everyMinutes === 'number' ? water.everyMinutes : d.water.everyMinutes;
  const snacks = Array.isArray(raw.snacks) ? raw.snacks.slice(0, MAX_SNACKS) : [];
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? raw.updatedAt : d.updatedAt,
    meals: {
      breakfast: timed(meals.breakfast, d.meals.breakfast),
      lunch: timed(meals.lunch, d.meals.lunch),
      dinner: timed(meals.dinner, d.meals.dinner),
    },
    snacks: d.snacks.map((def, i) => timed(snacks[i], def)),
    water: {
      enabled: bool(water.enabled, d.water.enabled),
      everyMinutes: (WATER_INTERVALS as readonly number[]).includes(every) ? every : d.water.everyMinutes,
      start: minutes(water.start, d.water.start),
      end: minutes(water.end, d.water.end),
      days: days(water.days, d.water.days),
    },
    sleep: {
      enabled: bool(sleep.enabled, d.sleep.enabled),
      bedtime: minutes(sleep.bedtime, d.sleep.bedtime),
      windDownMinutes: d.sleep.windDownMinutes,
      wakeEnabled: bool(sleep.wakeEnabled, d.sleep.wakeEnabled),
      wake: minutes(sleep.wake, d.sleep.wake),
      days: days(sleep.days, d.sleep.days),
    },
    quiet: {
      enabled: bool(quiet.enabled, d.quiet.enabled),
      useSleepTimes: bool(quiet.useSleepTimes, d.quiet.useSleepTimes),
      start: minutes(quiet.start, d.quiet.start),
      end: minutes(quiet.end, d.quiet.end),
    },
    smart: {
      skipLoggedMeals: bool(smart.skipLoggedMeals, d.smart.skipLoggedMeals),
      skipWaterWhenGoalMet: bool(smart.skipWaterWhenGoalMet, d.smart.skipWaterWhenGoalMet),
    },
  };
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

export type ReminderKind = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'water' | 'winddown' | 'wake';
export type ReminderChannel = 'meals' | 'water' | 'sleep';

export const CHANNEL_FOR: Record<ReminderKind, ReminderChannel> = {
  breakfast: 'meals',
  lunch: 'meals',
  dinner: 'meals',
  snack: 'meals',
  water: 'water',
  winddown: 'sleep',
  wake: 'sleep',
};

/** How many message variants each kind has (keys notif.<kind>.1 … n in lib/i18n). */
export const VARIANTS: Record<ReminderKind, number> = { breakfast: 3, lunch: 3, dinner: 3, snack: 3, water: 4, winddown: 3, wake: 3 };

export type PlannedReminder = {
  /** Stable id: the same reminder keeps the same id, so re-planning only changes what changed. */
  id: string;
  kind: ReminderKind;
  channel: ReminderChannel;
  at: Date;
  /** The day it's for (YYYY-MM-DD). */
  day: string;
  /** Which message to use (1-based), varies day to day. */
  variant: number;
  /** 0 or 1 for snack reminders. */
  slot?: number;
};

/** What has happened today, for the smart options. */
export type TodayState = {
  loggedMealTypes: ReadonlySet<'breakfast' | 'lunch' | 'dinner'>;
  snacksLogged: number;
  waterGoalReached: boolean;
};

/** The quiet window actually in use, or null. */
export function quietWindow(s: ReminderSettings): { start: Minutes; end: Minutes } | null {
  if (!s.quiet.enabled) return null;
  return s.quiet.useSleepTimes ? { start: s.sleep.bedtime, end: s.sleep.wake } : { start: s.quiet.start, end: s.quiet.end };
}

/** True if a time of day falls in quiet hours (start included, end not; may cross midnight). */
export function isQuiet(t: Minutes, q: { start: Minutes; end: Minutes } | null): boolean {
  if (!q || q.start === q.end) return false;
  return q.start < q.end ? t >= q.start && t < q.end : t >= q.start || t < q.end;
}

/** Water reminder times in a day: every N minutes from start to end (inclusive). */
export function waterTimes(w: ReminderSettings['water']): Minutes[] {
  const out: Minutes[] = [];
  if (w.end <= w.start) return out;
  for (let t = w.start; t <= w.end; t += w.everyMinutes) out.push(t);
  return out;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const pad = (n: number) => String(n).padStart(2, '0');
const at = (base: Date, dayOffset: number, t: Minutes) =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, Math.floor(t / 60), t % 60, 0, 0);

/**
 * Every reminder to schedule from `now` for the next `windowDays` days, soonest first, at most `max`.
 * Skips: switched off, wrong weekday, in quiet hours, already past, and (today only, with the smart
 * options) meals already logged and water once the goal is reached.
 */
export function planReminders(
  s: ReminderSettings,
  now: Date,
  today: TodayState,
  windowDays = WINDOW_DAYS,
  max = MAX_SCHEDULED,
): PlannedReminder[] {
  const quiet = quietWindow(s);
  const out: PlannedReminder[] = [];
  const todayKey = localDayKey(now);

  for (let offset = 0; offset < windowDays; offset++) {
    const date = at(now, offset, 0);
    const dayKey = localDayKey(date);
    const weekday = date.getDay();
    const isToday = dayKey === todayKey;

    const push = (kind: ReminderKind, t: Minutes, list: Weekday[], slot?: number, allowInQuiet = false) => {
      if (!list.includes(weekday)) return;
      if (!allowInQuiet && isQuiet(t, quiet)) return;
      const when = at(now, offset, t);
      if (when.getTime() <= now.getTime() + 30_000) return;
      const id = `nr_${kind}${slot ?? ''}_${dayKey.replace(/-/g, '')}${pad(Math.floor(t / 60))}${pad(t % 60)}`;
      out.push({
        id,
        kind,
        channel: CHANNEL_FOR[kind],
        at: when,
        day: dayKey,
        variant: (hash(`${dayKey}:${kind}:${t}`) % VARIANTS[kind]) + 1,
        ...(slot !== undefined ? { slot } : {}),
      });
    };

    for (const meal of ['breakfast', 'lunch', 'dinner'] as const) {
      const r = s.meals[meal];
      if (!r.enabled) continue;
      if (isToday && s.smart.skipLoggedMeals && today.loggedMealTypes.has(meal)) continue;
      push(meal, r.time, r.days);
    }

    s.snacks.forEach((r, i) => {
      if (!r.enabled) return;
      if (isToday && s.smart.skipLoggedMeals && today.snacksLogged > i) return;
      push('snack', r.time, r.days, i);
    });

    if (s.water.enabled && !(isToday && s.smart.skipWaterWhenGoalMet && today.waterGoalReached)) {
      for (const t of waterTimes(s.water)) push('water', t, s.water.days);
    }

    if (s.sleep.enabled) {
      // Wind-down is 30 minutes before bedtime (on the evening of that day).
      const wind = (s.sleep.bedtime - s.sleep.windDownMinutes + 1440) % 1440;
      push('winddown', wind, s.sleep.days);
      // Wake-up is the moment quiet hours end, so it's allowed through.
      if (s.sleep.wakeEnabled) push('wake', s.sleep.wake, s.sleep.days, undefined, true);
    }
  }

  out.sort((a, b) => a.at.getTime() - b.at.getTime());
  return out.slice(0, max);
}

/** "8:30" style label (24 h) for a time of day; the screen formats with the phone's locale. */
export const toDate = (t: Minutes, base = new Date()) => at(base, 0, t);
export const fromDate = (d: Date): Minutes => d.getHours() * 60 + d.getMinutes();
