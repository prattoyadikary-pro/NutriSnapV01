// The Supabase client needs native storage; these tests only cover the pure mapping functions.
jest.mock("@/lib/supabase", () => ({ requireSupabase: jest.fn() }));

import {
  canFavourite,
  choiceToItem,
  choiceToSnapshot,
  defaultGrams,
  foodRowToChoice,
  offProductToChoice,
  recentRowsToChoices,
  snapshotToChoice,
} from '@/lib/foods';
import { parseOffHit } from '@/lib/openFoodFacts';

const riceRow = {
  id: 'f0f0f0f0-0000-4000-8000-000000000001',
  name: 'Plain white rice, boiled',
  local_names: ['ভাত', 'bhat', 'rice'],
  serving_size: '250',
  serving_unit: 'plate',
  calories: '130',
  protein_g: '2.7',
  carbs_g: '28.2',
  fat_g: '0.3',
  fibre_g: '0.4',
  verified: false,
};

describe('food database choices', () => {
  it('maps a foods row, preferring a Latin-script local name', () => {
    const c = foodRowToChoice(riceRow);
    expect(c).toMatchObject({
      key: `db:${riceRow.id}`,
      name: 'Plain white rice, boiled',
      localName: 'Bhat',
      serving: { size: 250, unit: 'plate' },
      per100: { calories: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0.3, fibreG: 0.4 },
      source: 'database',
      foodId: riceRow.id,
      verified: false,
    });
    expect(defaultGrams(c)).toBe(250);
  });

  it('turns a choice into a meal item at any weight', () => {
    const item = choiceToItem(foodRowToChoice(riceRow), 375);
    expect(item).toMatchObject({ name: 'Plain white rice, boiled', grams: 375, calories: 488, carbsG: 105.8, source: 'database' });
  });

  it('round-trips favourites through the stored snapshot', () => {
    const c = foodRowToChoice(riceRow);
    const back = snapshotToChoice(c.key, JSON.parse(JSON.stringify(choiceToSnapshot(c))));
    expect(back).toMatchObject({ key: c.key, name: c.name, per100: c.per100, serving: c.serving, foodId: c.foodId });
    expect(snapshotToChoice('db:x', { name: 'No nutrition' })).toBeNull();
  });
});

describe('recent foods', () => {
  const row = (name: string, grams: number, extra = {}) => ({
    food_name: name,
    local_name: null,
    grams,
    calories: grams * 1.3,
    protein_g: 0,
    carbs_g: grams * 0.28,
    fat_g: 0,
    fibre_g: 0,
    food_id: null,
    source: 'ai',
    ...extra,
  });

  it('keeps the newest of each food and remembers the amount', () => {
    const list = recentRowsToChoices([row('Rice', 300), row('rice ', 100), row('Dal', 150), row('Nothing', 0)]);
    expect(list.map((c) => [c.name, c.lastGrams])).toEqual([
      ['Rice', 300],
      ['Dal', 150],
    ]);
    expect(list[0].per100.calories).toBeCloseTo(130);
    expect(defaultGrams(list[0])).toBe(300);
    expect(canFavourite(list[0])).toBe(false);
  });

  it('links database foods so they can be starred', () => {
    const [c] = recentRowsToChoices([row('Rice', 250, { food_id: riceRow.id, source: 'database' })]);
    expect(c).toMatchObject({ key: `db:${riceRow.id}`, source: 'database' });
    expect(canFavourite(c)).toBe(true);
  });
});

describe('Open Food Facts', () => {
  const hit = {
    code: '01149630',
    product_name: '  Digestive   biscuits ',
    brands: ['xx:Olympic'],
    serving_quantity: 15,
    serving_quantity_unit: 'g',
    nutriments: { 'energy-kcal_100g': 480, proteins_100g: 7, carbohydrates_100g: 64, fat_100g: 21, fiber_100g: 3.5 },
  };

  it('reads a search hit', () => {
    expect(parseOffHit(hit)).toEqual({
      code: '01149630',
      name: 'Digestive biscuits',
      brand: 'Olympic',
      per100: { calories: 480, proteinG: 7, carbsG: 64, fatG: 21, fibreG: 3.5 },
      serving: { size: 15, unit: 'serving' },
    });
  });

  it('falls back to kJ and handles missing fields', () => {
    const p = parseOffHit({ code: '123', product_name_en: 'Juice', brands: 'Pran, Other', nutriments: { 'energy-kj_100g': 200 } });
    expect(p).toEqual({ code: '123', name: 'Juice', brand: 'Pran', per100: { calories: 48, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 } });
  });

  it('skips products without a name, energy or a safe barcode', () => {
    expect(parseOffHit({ ...hit, product_name: '' })).toBeNull();
    expect(parseOffHit({ ...hit, nutriments: {} })).toBeNull();
    expect(parseOffHit({ ...hit, code: '../../x' })).toBeNull();
    expect(parseOffHit(null)).toBeNull();
  });

  it('makes a choice with the brand in the item name', () => {
    const c = offProductToChoice(parseOffHit(hit)!);
    expect(c.key).toBe('off:01149630');
    expect(canFavourite(c)).toBe(true);
    expect(choiceToItem(c, 30)).toMatchObject({ name: 'Digestive biscuits (Olympic)', calories: 144, source: 'off' });
  });
});
