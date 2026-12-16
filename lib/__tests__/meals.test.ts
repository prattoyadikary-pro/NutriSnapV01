import { localDayKey, mealTypeForTime, parseMealAnalysis, scaleItem, sumItems, type MealItem } from '@/lib/meals';

const rice = {
  name: 'Plain rice',
  portion: '1 cup (~160 g)',
  grams: 160,
  calories: 206,
  protein_g: 4.3,
  carbs_g: 45,
  fat_g: 0.4,
  fibre_g: 0.6,
};

describe('parseMealAnalysis', () => {
  it('reads a normal Gemini response', () => {
    const a = parseMealAnalysis({ isFood: true, items: [rice], notes: 'Looks like plain rice.', confidence: 'high' });
    expect(a.isFood).toBe(true);
    expect(a.confidence).toBe('high');
    expect(a.items[0]).toEqual({
      name: 'Plain rice',
      portion: '1 cup (~160 g)',
      grams: 160,
      calories: 206,
      proteinG: 4.3,
      carbsG: 45,
      fatG: 0.4,
      fibreG: 0.6,
    });
  });

  it('treats garbage as "not food"', () => {
    for (const raw of [null, undefined, 'hello', 42, [], { items: 'nope' }, { isFood: true, items: [] }]) {
      const a = parseMealAnalysis(raw);
      expect(a.isFood).toBe(false);
      expect(a.items).toEqual([]);
    }
  });

  it('respects isFood=false', () => {
    expect(parseMealAnalysis({ isFood: false, items: [rice] }).isFood).toBe(false);
  });

  it('clamps negative, huge and non-numeric values', () => {
    const a = parseMealAnalysis({
      isFood: true,
      items: [{ ...rice, grams: -5, protein_g: 'lots', carbs_g: 99999, fat_g: NaN, fibre_g: '2.5' }],
    });
    const item = a.items[0];
    expect(item.grams).toBe(0);
    expect(item.proteinG).toBe(0);
    expect(item.carbsG).toBe(500);
    expect(item.fatG).toBe(0);
    expect(item.fibreG).toBe(2.5);
  });

  it('fixes calories that disagree with the macros', () => {
    // 10 g protein + 20 g carbs + 10 g fat = 210 kcal, but the AI said 900
    const a = parseMealAnalysis({
      isFood: true,
      items: [{ ...rice, calories: 900, protein_g: 10, carbs_g: 20, fat_g: 10 }],
    });
    expect(a.items[0].calories).toBe(210);
  });

  it('keeps calories within 25% of the macros', () => {
    const a = parseMealAnalysis({ isFood: true, items: [{ ...rice, calories: 230 }] }); // macros ~ 201
    expect(a.items[0].calories).toBe(230);
  });

  it('drops nameless items, caps the list and trims long text', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...rice, name: `Item ${i}` }));
    const a = parseMealAnalysis({
      isFood: true,
      items: [{ ...rice, name: '   ' }, ...many],
      notes: 'x'.repeat(1000),
    });
    expect(a.items).toHaveLength(14); // first 15 raw items, minus the nameless one
    expect(a.notes).toHaveLength(300);
  });

  it('defaults confidence to medium', () => {
    expect(parseMealAnalysis({ isFood: true, items: [rice], confidence: 'very' }).confidence).toBe('medium');
  });
});

describe('scaleItem and sumItems', () => {
  const item: MealItem = parseMealAnalysis({ isFood: true, items: [rice] }).items[0];

  it('scales every nutrient', () => {
    const half = scaleItem(item, 0.5);
    expect(half.grams).toBe(80);
    expect(half.calories).toBe(103);
    expect(half.carbsG).toBe(22.5);
  });

  it('adds up items and rounds', () => {
    expect(sumItems([item, scaleItem(item, 2)])).toEqual({
      calories: 618,
      proteinG: 13,
      carbsG: 135,
      fatG: 1,
      fibreG: 2,
    });
    expect(sumItems([])).toEqual({ calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 });
  });
});

describe('meal times and days', () => {
  const at = (h: number) => new Date(2026, 11, 16, h, 30);
  it.each([
    [7, 'breakfast'],
    [13, 'lunch'],
    [17, 'snack'],
    [20, 'dinner'],
    [1, 'snack'],
  ] as const)('%i:30 is %s', (hour, type) => {
    expect(mealTypeForTime(at(hour))).toBe(type);
  });

  it('uses the local calendar day', () => {
    expect(localDayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
