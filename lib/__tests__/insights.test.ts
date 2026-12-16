import { buildInsights, joinOr, suggestFoods, type DayTargets, type InsightInput } from '@/lib/insights';
import type { Totals } from '@/lib/meals';

const targets: DayTargets = { calories: 2000, proteinG: 100, carbsG: 250, fatG: 65, fibreG: 28 };
const at = (h: number) => new Date(2026, 11, 16, h, 0);
const totals = (t: Partial<Totals>): Totals => ({ calories: 2000, proteinG: 100, carbsG: 250, fatG: 65, fibreG: 28, ...t });
const run = (t: Partial<Totals>, extra: Partial<InsightInput> = {}) =>
  buildInsights({ totals: totals(t), targets, mealCount: 3, now: at(20), dayComplete: false, countryCode: 'BD', diet: 'nonveg', ...extra });
const ids = (t: Partial<Totals>, extra: Partial<InsightInput> = {}) => run(t, extra).map((i) => i.id);

describe('buildInsights', () => {
  it('praises a balanced day in the evening', () => {
    expect(ids({})).toEqual(['good-day']);
  });

  it('says "good start" earlier in the day instead of judging', () => {
    expect(ids({ calories: 600, proteinG: 20, fibreG: 3 }, { now: at(11) })).toEqual(['on-track']);
  });

  it('asks for more protein by evening, with the amount and local foods', () => {
    const [p] = run({ proteinG: 52 }).filter((i) => i.id === 'protein-low');
    expect(p.message).toBe('You need about 50 g more protein. Try eggs, dal, chicken, fish or doi (yogurt).');
  });

  it("doesn't mention protein before evening", () => {
    expect(ids({ proteinG: 20 }, { now: at(13) })).not.toContain('protein-low');
  });

  it('suggests foods that fit a vegan diet and skips avoided foods', () => {
    const [p] = run({ proteinG: 30 }, { diet: 'vegan', avoidFoods: 'Peanuts, mushrooms' }).filter((i) => i.id === 'protein-low');
    expect(p.message).toContain('dal or chola (chickpeas)');
    expect(p.message).not.toMatch(/egg|chicken|fish|doi|milk|peanut/i);
  });

  it('uses foods from other countries, or general ones', () => {
    expect(suggestFoods('protein', 'IN', 'vegetarian')).toEqual(['eggs', 'dal', 'paneer', 'curd', 'chana']);
    expect(suggestFoods('protein', 'US', 'nonveg', '', 3)).toEqual(['eggs', 'lentils', 'chicken']);
  });

  it('flags low fibre by evening with fibre foods', () => {
    const [f] = run({ fibreG: 10 }).filter((i) => i.id === 'fibre-low');
    expect(f.message).toContain('10 g of your 28 g');
    expect(f.message).toContain('shak (leafy greens)');
  });

  it('notes fat or carbs above 120%', () => {
    expect(ids({ fatG: 80 })).toContain('fat-high');
    expect(ids({ fatG: 75 })).not.toContain('fat-high');
    expect(ids({ carbsG: 310 })).toContain('carbs-high');
  });

  it('gives a neutral note with a tip for tomorrow when well above target', () => {
    const [c] = run({ calories: 2500 }).filter((i) => i.id === 'calories-high');
    expect(c.message).toMatch(/about 500 kcal over/);
    expect(c.message).toMatch(/Tip for tomorrow/);
    expect(ids({ calories: 2250 })).not.toContain('calories-high');
  });

  it('reminds users to eat enough late in the day', () => {
    expect(ids({ calories: 900, proteinG: 95, fibreG: 28 }, { now: at(20) })).toContain('calories-low');
    expect(ids({ calories: 900, proteinG: 95, fibreG: 28 }, { now: at(15) })).not.toContain('calories-low');
  });

  it('handles days with nothing logged', () => {
    expect(ids({}, { mealCount: 0, now: at(10) })).toEqual([]);
    expect(ids({}, { mealCount: 0, now: at(21) })).toEqual(['nothing-logged']);
    expect(ids({}, { mealCount: 0, dayComplete: true })).toEqual(['nothing-logged']);
  });

  it('judges past days as complete', () => {
    const msgs = run({ proteinG: 40 }, { now: at(9), dayComplete: true });
    expect(msgs.map((i) => i.id)).toContain('protein-low');
    expect(msgs.find((i) => i.id === 'protein-low')?.message).toMatch(/^This day was about 60 g short/);
  });

  it('never uses judging words', () => {
    const cases: Partial<Totals>[] = [
      { calories: 3500, fatG: 150, carbsG: 450, proteinG: 20, fibreG: 2 },
      { calories: 300, proteinG: 5, fibreG: 1 },
      {},
    ];
    for (const t of cases) {
      for (const dayComplete of [false, true]) {
        for (const i of run(t, { dayComplete })) {
          expect(`${i.title} ${i.message}`).not.toMatch(/\b(bad|cheat|junk|guilt|guilty|naughty|unhealthy|failed|fail)\b/i);
        }
      }
    }
  });
});

describe('joinOr', () => {
  it('joins lists naturally', () => {
    expect(joinOr(['a'])).toBe('a');
    expect(joinOr(['a', 'b'])).toBe('a or b');
    expect(joinOr(['a', 'b', 'c'])).toBe('a, b or c');
  });
});
