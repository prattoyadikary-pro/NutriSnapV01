import {
  describePortion,
  localDayKey,
  mealTypeForTime,
  overallConfidence,
  parseMealAnalysis,
  portionPresets,
  portionRange,
  scaleItem,
  withGrams,
  sumItems,
  type MealItem,
} from '@/lib/meals';

// The shape returned by supabase/functions/analyze-meal
const rice = {
  name: 'Plain white rice',
  local_name: 'Bhat',
  grams: 160,
  calories: 206,
  protein_g: 4.3,
  carbs_g: 45,
  fat_g: 0.4,
  fibre_g: 0.6,
  confidence: 0.9,
};

describe('parseMealAnalysis', () => {
  it('reads a normal response from the server', () => {
    const a = parseMealAnalysis({ items: [rice], note: '', scans_left: 3 });
    expect(a.isFood).toBe(true);
    expect(a.confidence).toBe('high');
    expect(a.scansLeft).toBe(3);
    expect(a.items[0]).toEqual({
      name: 'Plain white rice',
      localName: 'Bhat',
      grams: 160,
      calories: 206,
      proteinG: 4.3,
      carbsG: 45,
      fatG: 0.4,
      fibreG: 0.6,
      confidence: 0.9,
      source: 'ai',
      aiGrams: 160,
    });
  });

  it('reads database-matched items and keeps their calories', () => {
    const a = parseMealAnalysis({
      items: [
        {
          ...rice,
          grams: 250,
          calories: 325, // database value: not "corrected" from the macros
          protein_g: 6.8,
          carbs_g: 70.5,
          fat_g: 0.8,
          fibre_g: 1,
          source: 'database',
          food_id: 'abc',
          matched_name: 'Plain white rice, boiled',
          per100: { calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fibre_g: 0.4 },
          serving: { size: 250, unit: 'plate' },
        },
      ],
      note: '',
    });
    expect(a.items[0]).toMatchObject({
      calories: 325,
      source: 'database',
      foodId: 'abc',
      matchedName: 'Plain white rice, boiled',
      per100: { calories: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0.3, fibreG: 0.4 },
      serving: { size: 250, unit: 'plate' },
      aiGrams: 250,
    });
  });

  it('treats garbage and empty lists as "not food", keeping the note', () => {
    for (const raw of [null, undefined, 'hello', 42, [], { items: 'nope' }, { items: [] }]) {
      const a = parseMealAnalysis(raw);
      expect(a.isFood).toBe(false);
      expect(a.items).toEqual([]);
    }
    expect(parseMealAnalysis({ items: [], note: "This doesn't look like food." }).notes).toBe(
      "This doesn't look like food.",
    );
  });

  it('drops a local name that just repeats the name, and a null one', () => {
    expect(parseMealAnalysis({ items: [{ ...rice, local_name: 'plain white rice' }] }).items[0].localName).toBeUndefined();
    expect(parseMealAnalysis({ items: [{ ...rice, local_name: null }] }).items[0].localName).toBeUndefined();
  });

  it('clamps negative, huge and non-numeric values', () => {
    const a = parseMealAnalysis({
      items: [{ ...rice, grams: -5, protein_g: 'lots', carbs_g: 99999, fat_g: NaN, fibre_g: '2.5', confidence: 7 }],
    });
    const item = a.items[0];
    expect(item.grams).toBe(0);
    expect(item.proteinG).toBe(0);
    expect(item.carbsG).toBe(500);
    expect(item.fatG).toBe(0);
    expect(item.fibreG).toBe(2.5);
    expect(item.confidence).toBe(1);
  });

  it('fixes calories that disagree with the macros', () => {
    // 10 g protein + 20 g carbs + 10 g fat = 210 kcal, but the AI said 900
    const a = parseMealAnalysis({ items: [{ ...rice, calories: 900, protein_g: 10, carbs_g: 20, fat_g: 10 }] });
    expect(a.items[0].calories).toBe(210);
  });

  it('keeps calories within 25% of the macros', () => {
    const a = parseMealAnalysis({ items: [{ ...rice, calories: 230 }] }); // macros ~ 201
    expect(a.items[0].calories).toBe(230);
  });

  it('drops nameless items, caps the list and trims long text', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...rice, name: `Item ${i}` }));
    const a = parseMealAnalysis({ items: [{ ...rice, name: '   ' }, ...many], note: 'x'.repeat(1000) });
    expect(a.items).toHaveLength(19); // first 20 raw items, minus the nameless one
    expect(a.notes).toHaveLength(300);
  });

  it('still reads meals saved by the older format (portion text, no confidence)', () => {
    const a = parseMealAnalysis({ items: [{ ...rice, local_name: undefined, confidence: undefined }], notes: 'old' });
    expect(a.notes).toBe('old');
    expect(a.confidence).toBe('medium');
  });
});

describe('overallConfidence', () => {
  it('is decided by the weakest item', () => {
    expect(overallConfidence([{ confidence: 0.9 }, { confidence: 0.95 }])).toBe('high');
    expect(overallConfidence([{ confidence: 0.9 }, { confidence: 0.6 }])).toBe('medium');
    expect(overallConfidence([{ confidence: 0.9 }, { confidence: 0.3 }])).toBe('low');
    expect(overallConfidence([{}])).toBe('medium');
  });
});

describe('scaleItem and sumItems', () => {
  const item: MealItem = parseMealAnalysis({ items: [rice] }).items[0];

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

describe('portions', () => {
  const matched: MealItem = {
    name: 'Plain white rice',
    grams: 250,
    calories: 325,
    proteinG: 6.8,
    carbsG: 70.5,
    fatG: 0.8,
    fibreG: 1,
    per100: { calories: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0.3, fibreG: 0.4 },
    serving: { size: 250, unit: 'plate' },
    aiGrams: 250,
  };

  it('recalculates everything from per-100 g values', () => {
    expect(withGrams(matched, 100)).toMatchObject({ grams: 100, calories: 130, proteinG: 2.7, carbsG: 28.2 });
    expect(withGrams(matched, 0)).toMatchObject({ grams: 0, calories: 0, proteinG: 0 });
  });

  it('never drifts when the portion is changed many times', () => {
    let item = matched;
    for (const g of [37, 512, 3, 999, 250]) item = withGrams(item, g);
    expect(item.calories).toBe(325);
    expect(item.carbsG).toBe(70.5);
  });

  it('works out per-100 g for AI-only items', () => {
    const ai = parseMealAnalysis({ items: [rice] }).items[0]; // 160 g, 206 kcal
    expect(withGrams(ai, 320).calories).toBe(412);
  });

  it('keeps an item without grams as it is (nothing to scale from)', () => {
    const noGrams: MealItem = { ...matched, per100: undefined, grams: 0 };
    expect(withGrams(noGrams, 100)).toMatchObject({ grams: 100, calories: 325 });
  });

  it('offers plate-based quick picks when the serving is known', () => {
    expect(portionPresets(matched)).toEqual([
      { label: '½ plate', grams: 125 },
      { label: '1 plate', grams: 250 },
      { label: '2 plates', grams: 500 },
    ]);
    expect(portionPresets({ ...matched, serving: { size: 250, unit: 'glass' } })[2].label).toBe('2 glasses');
    expect(portionPresets({ ...matched, serving: { size: 5, unit: 'tsp' } })[2].label).toBe('2 tsp');
  });

  it('falls back to half / as photographed / double', () => {
    const ai: MealItem = { ...matched, serving: undefined, per100: undefined, aiGrams: 150, grams: 150 };
    expect(portionPresets(ai).map((p) => [p.label, p.grams])).toEqual([
      ['Half', 75],
      ['As photographed', 150],
      ['Double', 300],
    ]);
  });

  it('gives a slider range of about 3x and a 10% step', () => {
    expect(portionRange(matched)).toEqual({ max: 750, step: 25 });
    expect(portionRange({ ...matched, serving: undefined, aiGrams: 30, grams: 30 })).toEqual({ max: 90, step: 5 });
  });

  it('describes the portion in servings when it is a neat multiple', () => {
    expect(describePortion(matched)).toBe('1 plate · 250 g');
    expect(describePortion(withGrams(matched, 125))).toBe('½ plate · 125 g');
    expect(describePortion(withGrams(matched, 375))).toBe('1½ plates · 375 g');
    expect(describePortion(withGrams(matched, 300))).toBe('300 g');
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
