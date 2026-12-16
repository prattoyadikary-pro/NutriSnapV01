// Tests the food-database matching step of the analyze-meal Edge Function (pure TypeScript).
import { applyMatches, type FoodMatchRow } from '../../supabase/functions/analyze-meal/match';
import type { AnalyzedItem } from '../../supabase/functions/analyze-meal/validate';

const rice: AnalyzedItem = {
  name: 'White rice',
  local_name: 'Bhat',
  grams: 200,
  calories: 300, // the AI's guess
  protein_g: 5,
  carbs_g: 60,
  fat_g: 1,
  fibre_g: 1,
  confidence: 0.9,
};
const mystery: AnalyzedItem = { ...rice, name: 'Mystery stew', local_name: null, grams: 150 };

const riceRow: FoodMatchRow = {
  idx: 0,
  food_id: 'food-1',
  name: 'Plain white rice, boiled',
  serving_size: '250', // Postgres numerics may arrive as strings
  serving_unit: 'plate',
  calories: '130',
  protein_g: '2.7',
  carbs_g: '28.2',
  fat_g: '0.3',
  fibre_g: '0.4',
  score: 1,
};

describe('applyMatches', () => {
  it("uses database nutrition with the AI's grams", () => {
    const [item] = applyMatches([rice], [riceRow]);
    expect(item).toMatchObject({
      name: 'White rice',
      local_name: 'Bhat',
      grams: 200,
      calories: 260,
      protein_g: 5.4,
      carbs_g: 56.4,
      fat_g: 0.6,
      fibre_g: 0.8,
      confidence: 0.9,
      source: 'database',
      food_id: 'food-1',
      matched_name: 'Plain white rice, boiled',
      serving: { size: 250, unit: 'plate' },
      per100: { calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fibre_g: 0.4 },
    });
  });

  it('keeps AI values for items without a match', () => {
    const [, other] = applyMatches([rice, mystery], [riceRow]);
    expect(other).toMatchObject({ ...mystery, source: 'ai', food_id: null, matched_name: null, per100: null, serving: null });
  });

  it('matches rows by position, not order', () => {
    const items = applyMatches([mystery, rice], [{ ...riceRow, idx: 1 }]);
    expect(items.map((i) => i.source)).toEqual(['ai', 'database']);
  });

  it('ignores broken rows and items with no grams', () => {
    expect(applyMatches([rice], [{ ...riceRow, calories: 'abc' }])[0].source).toBe('ai');
    expect(applyMatches([{ ...rice, grams: 0 }], [riceRow])[0].source).toBe('ai');
    expect(applyMatches([rice], null)[0].source).toBe('ai');
  });

  it('leaves out a serving that is missing or zero', () => {
    expect(applyMatches([rice], [{ ...riceRow, serving_size: null }])[0].serving).toBeNull();
    expect(applyMatches([rice], [{ ...riceRow, serving_size: 0 }])[0].serving).toBeNull();
  });
});
