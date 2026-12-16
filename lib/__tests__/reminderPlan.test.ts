import {
  defaultReminderSettings,
  hm,
  isQuiet,
  MAX_SCHEDULED,
  normalizeSettings,
  planReminders,
  waterTimes,
  type ReminderSettings,
  type TodayState,
} from '@/lib/reminderPlan';

// Thursday 17 Dec 2026, 07:00
const NOW = new Date(2026, 11, 17, 7, 0);
const NOTHING: TodayState = { loggedMealTypes: new Set(), snacksLogged: 0, waterGoalReached: false };
const s = (patch: (x: ReminderSettings) => void = () => undefined) => {
  const x = defaultReminderSettings();
  patch(x);
  return x;
};
const kinds = (list: { kind: string }[]) => list.map((r) => r.kind);
const todays = <T extends { day: string }>(list: T[]) => list.filter((r) => r.day === '2026-12-17');

describe('quiet hours', () => {
  it('handles windows that cross midnight', () => {
    const q = { start: hm(22, 30), end: hm(7) };
    expect(isQuiet(hm(23), q)).toBe(true);
    expect(isQuiet(hm(3), q)).toBe(true);
    expect(isQuiet(hm(7), q)).toBe(false); // the end is allowed (wake-up)
    expect(isQuiet(hm(12), q)).toBe(false);
  });
  it('same-day window', () => {
    expect(isQuiet(hm(14), { start: hm(13), end: hm(15) })).toBe(true);
    expect(isQuiet(hm(15), { start: hm(13), end: hm(15) })).toBe(false);
  });
});

describe('water times', () => {
  it('every 90 minutes from 9:00 to 21:00', () => {
    expect(waterTimes({ enabled: true, everyMinutes: 90, start: hm(9), end: hm(21), days: [] })).toEqual([
      hm(9), hm(10, 30), hm(12), hm(13, 30), hm(15), hm(16, 30), hm(18), hm(19, 30), hm(21),
    ]);
  });
});

describe('planReminders', () => {
  it('plans meals and water for 3 days with defaults, soonest first', () => {
    const plan = planReminders(s(), NOW, NOTHING);
    const today = todays(plan);
    expect(kinds(today).filter((k) => k !== 'water')).toEqual(['breakfast', 'lunch', 'dinner']);
    expect(today.filter((r) => r.kind === 'water')).toHaveLength(9);
    expect(new Set(plan.map((r) => r.day))).toEqual(new Set(['2026-12-17', '2026-12-18', '2026-12-19']));
    for (let i = 1; i < plan.length; i++) expect(plan[i].at.getTime()).toBeGreaterThanOrEqual(plan[i - 1].at.getTime());
  });

  it('skips times already past', () => {
    const plan = planReminders(s(), new Date(2026, 11, 17, 14, 0), NOTHING);
    expect(kinds(todays(plan))).not.toContain('breakfast');
    expect(kinds(todays(plan))).not.toContain('lunch');
    expect(kinds(todays(plan))).toContain('dinner');
  });

  it('smart: skips a meal already logged today (only today)', () => {
    const plan = planReminders(s(), NOW, { ...NOTHING, loggedMealTypes: new Set(['breakfast']) });
    expect(kinds(todays(plan))).not.toContain('breakfast');
    expect(plan.filter((r) => r.kind === 'breakfast')).toHaveLength(2); // tomorrow and the day after
  });

  it('smart: stops water today once the goal is reached', () => {
    const plan = planReminders(s(), NOW, { ...NOTHING, waterGoalReached: true });
    expect(kinds(todays(plan))).not.toContain('water');
    expect(plan.some((r) => r.kind === 'water' && r.day === '2026-12-18')).toBe(true);
  });

  it('smart options can be turned off', () => {
    const plan = planReminders(s((x) => (x.smart = { skipLoggedMeals: false, skipWaterWhenGoalMet: false })), NOW, {
      loggedMealTypes: new Set(['breakfast']),
      snacksLogged: 2,
      waterGoalReached: true,
    });
    expect(kinds(todays(plan))).toEqual(expect.arrayContaining(['breakfast', 'water']));
  });

  it('respects days of the week', () => {
    // Breakfast only at weekends (Sat 19 is in the window; Thu 17 and Fri 18 are not weekend days)
    const plan = planReminders(s((x) => (x.meals.breakfast.days = [0, 6])), NOW, NOTHING);
    expect(plan.filter((r) => r.kind === 'breakfast').map((r) => r.day)).toEqual(['2026-12-19']);
  });

  it('never reminds during quiet hours, but the wake-up comes through', () => {
    const plan = planReminders(
      s((x) => {
        x.sleep.enabled = true;
        x.sleep.wakeEnabled = true;
        x.water = { ...x.water, start: hm(6), end: hm(23, 30), everyMinutes: 60 };
      }),
      new Date(2026, 11, 17, 5, 0),
      NOTHING,
    );
    for (const r of plan) {
      const t = r.at.getHours() * 60 + r.at.getMinutes();
      if (r.kind !== 'wake') expect(t >= hm(7) && t < hm(22, 30)).toBe(true);
    }
    expect(plan.find((r) => r.kind === 'wake')?.at.getHours()).toBe(7);
    // Wind-down 30 min before a 22:30 bedtime
    const wind = plan.find((r) => r.kind === 'winddown')!;
    expect([wind.at.getHours(), wind.at.getMinutes()]).toEqual([22, 0]);
  });

  it('snack reminders: up to two, skipped as snacks get logged', () => {
    const both = s((x) => x.snacks.forEach((sn) => (sn.enabled = true)));
    expect(todays(planReminders(both, NOW, NOTHING)).filter((r) => r.kind === 'snack')).toHaveLength(2);
    expect(todays(planReminders(both, NOW, { ...NOTHING, snacksLogged: 1 })).filter((r) => r.kind === 'snack')).toHaveLength(1);
  });

  it('stays under the iOS limit with frequent water reminders', () => {
    const busy = s((x) => {
      x.water = { ...x.water, everyMinutes: 30, start: hm(7), end: hm(22) };
      x.snacks.forEach((sn) => (sn.enabled = true));
      x.sleep.enabled = true;
    });
    const plan = planReminders(busy, NOW, NOTHING);
    expect(plan.length).toBeLessThanOrEqual(MAX_SCHEDULED);
    expect(plan[0].day).toBe('2026-12-17'); // the soonest are kept
  });

  it('ids are stable and unique; channels match', () => {
    const a = planReminders(s(), NOW, NOTHING);
    const b = planReminders(s(), new Date(2026, 11, 17, 7, 5), NOTHING);
    expect(new Set(a.map((r) => r.id)).size).toBe(a.length);
    expect(a.map((r) => r.id)).toEqual(b.map((r) => r.id));
    expect(a.find((r) => r.kind === 'water')?.channel).toBe('water');
    expect(a.find((r) => r.kind === 'lunch')?.channel).toBe('meals');
  });
});

describe('normalizeSettings', () => {
  it('fills gaps and fixes bad values', () => {
    const n = normalizeSettings({ meals: { lunch: { enabled: false, time: 99999, days: [1, 1, 9, 'x'] } }, water: { everyMinutes: 7 }, snacks: [{}, {}, {}] });
    expect(n.meals.lunch).toEqual({ enabled: false, time: 1439, days: [1] });
    expect(n.meals.breakfast).toEqual(defaultReminderSettings().meals.breakfast);
    expect(n.water.everyMinutes).toBe(90);
    expect(n.snacks).toHaveLength(2);
  });
  it('anything else gives defaults', () => {
    expect(normalizeSettings(null)).toEqual(defaultReminderSettings());
    expect(normalizeSettings('x')).toEqual(defaultReminderSettings());
  });
});
