import { withGrams, type MealItem } from '@/lib/meals';
import { mealItemToRow, rowToLoggedMeal, rowToMealItem, type MealRow } from '@/lib/mealRows';

const row: MealRow = {
  id: 'meal-1',
  meal_date: '2026-12-18',
  meal_type: 'lunch',
  photo_path: 'user/photo.jpg',
  created_at: '2026-12-18T07:30:00Z',
  meal_items: [
    {
      food_name: 'Masoor dal',
      local_name: null,
      portion: null,
      grams: '150',
      calories: '113',
      protein_g: '7',
      carbs_g: '15',
      fat_g: '4',
      fibre_g: '4',
      source: 'ai',
      confidence: '0.5',
      food_id: null,
      ai_grams: '150',
      created_at: '2026-12-18T07:30:01Z',
    },
    {
      food_name: 'Plain white rice',
      local_name: 'Bhat',
      portion: '1 plate · 250 g',
      grams: 250,
      calories: 325,
      protein_g: 6.8,
      carbs_g: 70.5,
      fat_g: 0.8,
      fibre_g: 1,
      source: 'database',
      confidence: 0.9,
      food_id: 'food-1',
      ai_grams: 250,
      created_at: '2026-12-18T07:30:00Z',
    },
  ],
};

describe('rowToLoggedMeal', () => {
  it('reads a meal with its items in the order they were added', () => {
    const meal = rowToLoggedMeal(row);
    expect(meal).toMatchObject({ id: 'meal-1', day: '2026-12-18', mealType: 'lunch', source: 'scan', photoPath: 'user/photo.jpg' });
    expect(meal.items.map((i) => i.name)).toEqual(['Plain white rice', 'Masoor dal']);
    expect(meal.items[1]).toEqual({
      name: 'Masoor dal',
      grams: 150,
      calories: 113,
      proteinG: 7,
      carbsG: 15,
      fatG: 4,
      fibreG: 4,
      source: 'ai',
      confidence: 0.5,
      aiGrams: 150,
    });
    expect(meal.items[0]).toMatchObject({ localName: 'Bhat', foodId: 'food-1', source: 'database' });
  });

  it('treats meals without a photo as manual and unknown meal types as snacks', () => {
    const meal = rowToLoggedMeal({ ...row, photo_path: null, meal_type: 'brunch', meal_items: null });
    expect(meal).toMatchObject({ source: 'manual', mealType: 'snack', items: [] });
    expect(meal.photoPath).toBeUndefined();
  });
});

describe('mealItemToRow', () => {
  const rice: MealItem = {
    name: '  Plain white rice ',
    localName: 'Bhat',
    grams: 250,
    calories: 325,
    proteinG: 6.84,
    carbsG: 70.5,
    fatG: 0.75,
    fibreG: 1,
    source: 'database',
    foodId: 'food-1',
    confidence: 0.9,
    aiGrams: 250,
    serving: { size: 250, unit: 'plate' },
    per100: { calories: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0.3, fibreG: 0.4 },
  };

  it('writes what log_meal expects, rounded', () => {
    expect(mealItemToRow(withGrams(rice, 375))).toEqual({
      food_name: 'Plain white rice',
      local_name: 'Bhat',
      portion: '1½ plates · 375 g',
      grams: 375,
      calories: 488,
      protein_g: 10.1,
      carbs_g: 105.8,
      fat_g: 1.1,
      fibre_g: 1.5,
      source: 'database',
      confidence: 0.9,
      food_id: 'food-1',
      ai_grams: 250,
    });
  });

  it('round-trips through the database shape', () => {
    const back = rowToMealItem(mealItemToRow(rice));
    expect(back).toMatchObject({ name: 'Plain white rice', grams: 250, calories: 325, foodId: 'food-1', localName: 'Bhat' });
  });

  it('defaults manual items and never sends an empty name', () => {
    expect(mealItemToRow({ name: ' ', grams: 0, calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 })).toMatchObject({
      food_name: 'Food',
      source: 'manual',
      portion: null,
    });
  });
});
