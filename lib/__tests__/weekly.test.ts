import type { DayTargets } from '@/lib/insights';
import type { LoggedMeal } from '@/lib/mealRows';
import { summarizeWeek, weekDays } from '@/lib/weekly';

const targets: DayTargets = { calories: 2000, proteinG: 100, carbsG: 250, fatG: 65, fibreG: 28 };
const meal = (day: string, calories: number, proteinG: number, fibreG: number): LoggedMeal => ({
  id: `${day}-${calories}`,
  day,
  mealType: 'lunch',
  createdAt: `${day}T12:00:00Z`,
  source: 'manual',
  items: [{ name: 'Food', grams: 100, calories, proteinG, carbsG: 0, fatG: 0, fibreG }],
});

describe('weekDays', () => {
  it('lists 7 days ending on the given day, across a month boundary', () => {
    expect(weekDays(new Date(2026, 11, 3))).toEqual([
      '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03',
    ]);
  });
});

describe('summarizeWeek', () => {
  const end = new Date(2026, 11, 16);

  it('averages over logged days and counts days on target', () => {
    const s = summarizeWeek(
      [
        meal('2026-12-16', 1000, 50, 20),
        meal('2026-12-16', 1000, 50, 10), // 2000 kcal, 100 g protein: on target
        meal('2026-12-15', 1500, 60, 30), // 75%: not on target, short on protein and calories
        meal('2026-12-14', 2150, 80, 10), // on target, short on protein and fibre
        meal('2026-12-01', 9000, 0, 0), // outside the week
      ],
      targets,
      end,
    );
    expect(s.loggedDays).toBe(3);
    expect(s.avgCalories).toBe(1883);
    expect(s.avgProteinG).toBe(80);
    expect(s.daysOnTarget).toBe(2);
    expect(s.shortfall).toEqual({ key: 'protein', days: 2 });
    expect(s.days).toHaveLength(7);
    expect(s.days[6]).toMatchObject({ day: '2026-12-16', logged: true, onTarget: true });
    expect(s.days[0].logged).toBe(false);
  });

  it('handles an empty week', () => {
    const s = summarizeWeek([], targets, end);
    expect(s).toMatchObject({ loggedDays: 0, avgCalories: 0, avgProteinG: 0, daysOnTarget: 0, shortfall: null });
  });

  it('reports fibre when it is the most common gap', () => {
    const s = summarizeWeek([meal('2026-12-16', 2000, 100, 5), meal('2026-12-15', 2000, 100, 5)], targets, end);
    expect(s.shortfall).toEqual({ key: 'fibre', days: 2 });
  });
});
