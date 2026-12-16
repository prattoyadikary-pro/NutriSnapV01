import {
  bestStreak,
  currentStreak,
  dayXp,
  earnedAchievements,
  healthScore,
  levelFor,
  levelThreshold,
  scoreTier,
  weekRecap,
  XP,
  type DaySummary,
} from '@/lib/motivation';

// Thursday 17 Dec 2026, noon. Week runs Mon 14 – Sun 20.
const TODAY = new Date(2026, 11, 17, 12);
const T = { proteinG: 100, fibreG: 30, waterGlasses: 8 };

const day = (key: string, p: Partial<DaySummary> = {}): DaySummary => ({
  day: key,
  meals: 1,
  scanMeals: 0,
  planMeals: 0,
  calories: 500,
  proteinG: 20,
  fibreG: 5,
  foods: 2,
  glasses: 0,
  ...p,
});

describe('currentStreak (one rest day per week)', () => {
  it('counts consecutive logged days and today', () => {
    const s = currentStreak(['2026-12-15', '2026-12-16', '2026-12-17'], TODAY);
    expect(s).toMatchObject({ days: 3, loggedToday: true, restDays: [], restAvailable: true });
  });

  it("doesn't break just because today isn't logged yet", () => {
    expect(currentStreak(['2026-12-15', '2026-12-16'], TODAY).days).toBe(2);
  });

  it('one missed day in a week is a rest day and keeps the streak', () => {
    // Tue 15 logged, Wed 16 missed, Thu 17 logged
    const s = currentStreak(['2026-12-14', '2026-12-15', '2026-12-17'], TODAY);
    expect(s.days).toBe(3);
    expect(s.restDays).toEqual(['2026-12-16']);
    expect(s.restAvailable).toBe(false);
  });

  it('two missed days in a row end the run', () => {
    expect(currentStreak(['2026-12-13', '2026-12-14', '2026-12-17'], TODAY).days).toBe(1);
  });

  it('a second miss in the same week ends the run', () => {
    // Week of 7–13: misses on 9 and 12 → the run reaches back only to the 10th.
    const days = ['2026-12-08', '2026-12-10', '2026-12-11', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'];
    const s = currentStreak(days, TODAY);
    expect(s.days).toBe(6); // 16,15,14,13,(12 rest),11,10
    expect(s.restDays).toEqual(['2026-12-12']);
  });

  it('each week gets its own rest day', () => {
    // Miss Sun 13 (week of the 7th) and Wed 16 (week of the 14th)
    const days = ['2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15', '2026-12-17'];
    const s = currentStreak(days, TODAY);
    expect(s.days).toBe(5);
    expect(s.restDays).toEqual(['2026-12-16', '2026-12-13']);
  });

  it('a rest day needs a logged day before it', () => {
    expect(currentStreak(['2026-12-16'], TODAY)).toMatchObject({ days: 1, restDays: [] });
    expect(currentStreak([], TODAY).days).toBe(0);
  });
});

describe('bestStreak', () => {
  it('finds the longest run with rest days', () => {
    expect(bestStreak(['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-20'])).toBe(4);
    expect(bestStreak([])).toBe(0);
  });
});

describe('healthScore', () => {
  it('is null when nothing is logged (never a discouraging 0)', () => {
    expect(healthScore(day('d', { meals: 0, glasses: 0 }), T)).toBeNull();
  });

  it('gives 100 for a balanced day', () => {
    expect(healthScore(day('d', { proteinG: 100, fibreG: 30, glasses: 8, foods: 6 }), T)?.score).toBe(100);
  });

  it('caps each part, so more is never needed beyond the goal', () => {
    expect(healthScore(day('d', { proteinG: 300, fibreG: 90, glasses: 20, foods: 20 }), T)?.score).toBe(100);
  });

  it('ignores calories: eating less never raises the score', () => {
    const base = { proteinG: 60, fibreG: 15, glasses: 4, foods: 3 };
    const low = healthScore(day('d', { ...base, calories: 600 }), T)!.score;
    const normal = healthScore(day('d', { ...base, calories: 2200 }), T)!.score;
    expect(low).toBe(normal);
  });

  it('suggests the parts with the most room to grow', () => {
    const s = healthScore(day('d', { proteinG: 100, fibreG: 0, glasses: 0, foods: 6 }), T)!;
    expect(s.tips).toEqual(['fibre', 'water']);
  });

  it('tiers are all encouraging', () => {
    expect([scoreTier(10), scoreTier(60), scoreTier(90)]).toEqual(['growing', 'good', 'great']);
  });
});

describe('XP and levels', () => {
  it('rewards logging, water and plans, capped per day', () => {
    expect(dayXp(day('d', { meals: 3, glasses: 4, planMeals: 2 }), 8)).toBe(XP.dayLogged + 30 + 8 + 30);
    expect(dayXp(day('d', { meals: 12, glasses: 30 }), 8)).toBe(XP.dayLogged + 50 + 16);
    expect(dayXp(day('d', { meals: 0, glasses: 0 }), 8)).toBe(0);
  });

  it('never depends on calories', () => {
    expect(dayXp(day('d', { calories: 400 }), 8)).toBe(dayXp(day('d', { calories: 2400 }), 8));
  });

  it('levels get a little longer each time', () => {
    expect([1, 2, 3, 4, 5].map(levelThreshold)).toEqual([0, 100, 250, 450, 700]);
    expect(levelFor(0)).toMatchObject({ level: 1, progress: 0 });
    expect(levelFor(260)).toMatchObject({ level: 3, intoLevel: 10, levelSize: 200 });
  });
});

describe('earnedAchievements', () => {
  const input = (days: DaySummary[], extra: Partial<{ distinctFoods: number; plansCreated: number }> = {}) => ({
    days,
    distinctFoods: 0,
    plansCreated: 0,
    targets: T,
    today: TODAY,
    ...extra,
  });

  it('first log and first scan', () => {
    const got = earnedAchievements(input([day('2026-12-17', { scanMeals: 1 })]), 0);
    expect(got.has('first_log')).toBe(true);
    expect(got.has('first_scan')).toBe(true);
    expect(got.has('streak_3')).toBe(false);
  });

  it('7-day streak, protein 5 times, 30 glasses', () => {
    const days = Array.from({ length: 7 }, (_, i) => day(`2026-12-${String(11 + i).padStart(2, '0')}`, { proteinG: 110, glasses: 5 }));
    const got = earnedAchievements(input(days), 0);
    expect([...got]).toEqual(expect.arrayContaining(['streak_3', 'streak_7', 'protein_5', 'water_30']));
    expect(got.has('streak_30')).toBe(false);
  });

  it('plans and variety', () => {
    const got = earnedAchievements(input([day('2026-12-17', { planMeals: 3 })], { plansCreated: 1, distinctFoods: 25 }), 0);
    expect([...got]).toEqual(expect.arrayContaining(['plan_created', 'plan_day', 'variety_25']));
  });

  it('no badge for eating below target', () => {
    const tiny = Array.from({ length: 10 }, (_, i) => day(`2026-12-${String(1 + i).padStart(2, '0')}`, { calories: 300 }));
    const got = earnedAchievements(input(tiny), 0);
    // Only logging-based badges: nothing about low calories exists.
    for (const id of got) expect(['first_log', 'streak_3', 'streak_7']).toContain(id);
  });
});

describe('weekRecap', () => {
  it('summarises the week and picks a kind highlight', () => {
    const days = [
      day('2026-12-15', { proteinG: 100, glasses: 8, foods: 6, fibreG: 30 }),
      day('2026-12-16', { proteinG: 100, glasses: 8 }),
      day('2026-12-10', { proteinG: 100 }), // last week: ignored
    ];
    const r = weekRecap(days, TODAY, T);
    expect(r).toMatchObject({ weekStart: '2026-12-14', weekEnd: '2026-12-20', daysLogged: 2, meals: 2, glasses: 16, proteinDays: 2, waterDays: 2 });
    expect(r.bestScore).toBe(100);
    expect(['protein', 'water']).toContain(r.highlight);
  });

  it('an empty week is a fresh start, not a failure', () => {
    expect(weekRecap([], TODAY, T)).toMatchObject({ daysLogged: 0, avgScore: null, highlight: 'start' });
  });
});
