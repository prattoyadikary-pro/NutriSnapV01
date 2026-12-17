// Tests the pure checks of the generate-plan Edge Function.
import {
  allergyProblems,
  avoidTerms,
  dayTotals,
  planProblems,
  rebalanceDay,
  reviewPlan,
  targetProblems,
  validatePlan,
  type PlanDay,
  type Targets,
} from '../../supabase/functions/generate-plan/plan';

const dish = (name: string, grams: number, p: number, c: number, f: number, fibre = 2) => ({
  name,
  local_name: null,
  grams,
  calories: Math.round(4 * p + 4 * c + 9 * f),
  protein_g: p,
  carbs_g: c,
  fat_g: f,
  fibre_g: fibre,
});

const day = (): PlanDay => ({
  meals: [
    { type: 'breakfast', name: 'Roti and egg', dishes: [dish('Roti', 80, 7, 40, 3), dish('Boiled egg', 100, 13, 1, 10)] },
    { type: 'lunch', name: 'Rice, dal and fish', dishes: [dish('Rice', 250, 7, 70, 1), dish('Masoor dal', 150, 9, 20, 4, 6), dish('Rui fish curry', 150, 25, 4, 12)] },
    { type: 'dinner', name: 'Chicken and vegetables', dishes: [dish('Rice', 200, 5, 56, 1), dish('Chicken curry', 150, 28, 5, 14), dish('Mixed vegetables', 150, 3, 12, 5, 5)] },
    { type: 'snack', name: 'Fruit', dishes: [dish('Banana', 120, 1, 27, 0, 3)] },
  ],
});

const plan = (days = 1) => ({
  days: Array.from({ length: days }, day),
  shopping_list: [{ item: 'Rice', quantity: '2 kg' }, { item: 'Rui fish', quantity: '500 g' }],
  tips: ['Cook dal in bulk.'],
});

describe('validatePlan', () => {
  it('accepts a well-formed plan', () => {
    const r = validatePlan(plan(), 1);
    expect(r.ok).toBe(true);
  });

  it('rejects the wrong number of days, missing meals and silly numbers', () => {
    expect(validatePlan(plan(1), 7)).toMatchObject({ ok: false });
    const p = plan();
    p.days[0].meals = p.days[0].meals.slice(0, 2);
    expect(validatePlan(p, 1)).toMatchObject({ ok: false, reason: expect.stringContaining('3 to 6 meals') });
    const q = plan();
    (q.days[0].meals[0].dishes[0] as { grams: number }).grams = -5;
    expect(validatePlan(q, 1)).toMatchObject({ ok: false });
  });

  it('recomputes calories from the macros when they do not match', () => {
    const p = plan();
    const d = p.days[0].meals[0].dishes[0];
    d.calories = 900;
    const r = validatePlan(p, 1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.days[0].meals[0].dishes[0].calories).toBe(Math.round(4 * d.protein_g + 4 * d.carbs_g + 9 * d.fat_g));
  });

  it('tidies small mistakes instead of rejecting the plan', () => {
    const p = plan() as unknown as { days: unknown[]; shopping_list: unknown[] };
    p.days.push(p.days[0]); // an extra day
    p.shopping_list = [
      { item: 'Boneless skinless chicken breast fillets for the curry and the lunch salads', quantity: '1 kg' },
      { item: '', quantity: '2' },
      'Rice',
    ];
    const r = validatePlan(p, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.days).toHaveLength(1);
    expect(r.value.shopping_list.map((x) => x.item)).toEqual([expect.stringMatching(/^Boneless .*…$/), 'Rice']);
    expect(r.value.shopping_list[0].item.length).toBeLessThanOrEqual(60);
  });
});

describe('targets', () => {
  const totals = dayTotals(day());
  const exact: Targets = { calories: totals.calories, protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g };

  it('passes within 5% and flags bigger misses', () => {
    expect(targetProblems(totals, exact)).toEqual([]);
    expect(targetProblems(totals, { ...exact, calories: Math.round(totals.calories * 1.04) })).toEqual([]);
    const p = targetProblems(totals, { ...exact, calories: Math.round(totals.calories * 1.2) });
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/^calories/);
    expect(planProblems(plan(2), { ...exact, protein_g: exact.protein_g * 1.5 })).toHaveLength(2);
  });

  it('rebalances portions so a day lands within 5% of new targets', () => {
    const targets: Targets = {
      calories: Math.round(totals.calories * 1.18),
      protein_g: Math.round(totals.protein_g * 1.25),
      carbs_g: Math.round(totals.carbs_g * 1.12),
      fat_g: Math.round(totals.fat_g * 1.15),
    };
    expect(targetProblems(totals, targets).length).toBeGreaterThan(0);
    const fixed = rebalanceDay(day(), targets);
    expect(targetProblems(dayTotals(fixed), targets)).toEqual([]);
    // Same foods, only portions changed, in 5 g steps.
    expect(fixed.meals.flatMap((m) => m.dishes.map((d) => d.name))).toEqual(day().meals.flatMap((m) => m.dishes.map((d) => d.name)));
    for (const d of fixed.meals.flatMap((m) => m.dishes)) expect(d.grams % 5).toBe(0);
  });

  it('keeps portions within limits when targets are unreachable', () => {
    const fixed = rebalanceDay(day(), { calories: totals.calories * 3, protein_g: 400, carbs_g: 900, fat_g: 200 });
    const before = day().meals.flatMap((m) => m.dishes);
    fixed.meals.flatMap((m) => m.dishes).forEach((d, i) => expect(d.grams).toBeLessThanOrEqual(Math.round((before[i].grams * 1.6) / 5) * 5));
    expect(targetProblems(dayTotals(fixed), { calories: totals.calories * 3, protein_g: 400, carbs_g: 900, fat_g: 200 }).length).toBeGreaterThan(0);
  });
});

describe('allergies', () => {
  it('expands common allergens to local food names', () => {
    expect(avoidTerms('Fish, nuts')).toEqual(expect.arrayContaining(['fish', 'rui', 'ilish', 'cashew', 'almond']));
    expect(avoidTerms('')).toEqual([]);
  });

  it('finds allergy foods in dishes and the shopping list', () => {
    const hits = allergyProblems(plan(), 'fish');
    expect(hits).toEqual(expect.arrayContaining([expect.stringContaining('Rui fish curry'), expect.stringContaining('shopping list: "Rui fish"')]));
    expect(allergyProblems(plan(), 'egg')).toEqual([expect.stringContaining('Boiled egg')]);
    expect(allergyProblems(plan(), 'dairy')).toEqual([]);
  });

  it('matches whole words only', () => {
    const p = plan();
    p.days[0].meals[3].dishes[0].name = 'Nutritious banana';
    expect(allergyProblems(p, 'nuts')).toEqual([]);
  });

  it('reviewPlan combines allergy and target problems', () => {
    const t = dayTotals(day());
    expect(reviewPlan(plan(), { calories: t.calories, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g }, 'peanuts')).toEqual([]);
    expect(reviewPlan(plan(), { calories: 4000, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g }, 'fish').length).toBe(3);
  });
});
