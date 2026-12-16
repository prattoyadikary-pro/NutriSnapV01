import {
  localDayKey,
  mealTypeForTime,
  overallConfidence,
  parseMealAnalysis,
  scaleItem,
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
