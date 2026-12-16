/**
 * Mapping between logged meals in the app and the Supabase tables `meals` / `meal_items`.
 * Pure functions only (unit-tested).
 */
import { describePortion, type MealItem, type MealItemSource, type MealType } from '@/lib/meals';

/** A meal the user logged (stored in Supabase). */
export type LoggedMeal = {
  id: string;
  day: string; // YYYY-MM-DD, the user's local date
  mealType: MealType;
  items: MealItem[];
  createdAt: string;
  source: 'scan' | 'manual';
  /** Scanned meals: the photo in the private "meal-photos" bucket. */
  photoPath?: string;
};

export type MealItemRow = {
  id?: string;
  food_name: string;
  local_name?: string | null;
  portion?: string | null;
  grams: number | string;
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  fibre_g: number | string;
  source?: string | null;
  confidence?: number | string | null;
  food_id?: string | null;
  ai_grams?: number | string | null;
  created_at?: string;
};

export type MealRow = {
  id: string;
  meal_date: string;
  meal_type: string;
  photo_path: string | null;
  created_at: string;
  meal_items?: MealItemRow[] | null;
};

/** Columns to select, including the items. */
export const MEAL_SELECT =
  'id, meal_date, meal_type, photo_path, created_at, meal_items(id, food_name, local_name, portion, grams, calories, protein_g, carbs_g, fat_g, fibre_g, source, confidence, food_id, ai_grams, created_at)';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const SOURCES: MealItemSource[] = ['ai', 'database', 'manual', 'off'];

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

export function rowToMealItem(row: MealItemRow): MealItem {
  const item: MealItem = {
    name: row.food_name,
    grams: n(row.grams),
    calories: n(row.calories),
    proteinG: n(row.protein_g),
    carbsG: n(row.carbs_g),
    fatG: n(row.fat_g),
    fibreG: n(row.fibre_g),
  };
  if (row.local_name) item.localName = row.local_name;
  if (row.portion) item.portion = row.portion;
  if (row.source && (SOURCES as string[]).includes(row.source)) item.source = row.source as MealItemSource;
  if (row.confidence !== null && row.confidence !== undefined) item.confidence = n(row.confidence);
  if (row.food_id) item.foodId = row.food_id;
  if (row.ai_grams !== null && row.ai_grams !== undefined) item.aiGrams = n(row.ai_grams);
  return item;
}

export function rowToLoggedMeal(row: MealRow): LoggedMeal {
  const items = [...(row.meal_items ?? [])]
    .sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
    .map(rowToMealItem);
  const meal: LoggedMeal = {
    id: row.id,
    day: row.meal_date,
    mealType: (MEAL_TYPES as string[]).includes(row.meal_type) ? (row.meal_type as MealType) : 'snack',
    items,
    createdAt: row.created_at,
    source: row.photo_path ? 'scan' : 'manual',
  };
  if (row.photo_path) meal.photoPath = row.photo_path;
  return meal;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** An item as public.log_meal expects it. */
export function mealItemToRow(item: MealItem): MealItemRow {
  return {
    food_name: item.name.trim().slice(0, 120) || 'Food',
    local_name: item.localName ?? null,
    portion: item.serving || item.portion ? describePortion(item) : null,
    grams: Math.round(n(item.grams)),
    calories: Math.round(n(item.calories)),
    protein_g: round1(n(item.proteinG)),
    carbs_g: round1(n(item.carbsG)),
    fat_g: round1(n(item.fatG)),
    fibre_g: round1(n(item.fibreG)),
    source: item.source ?? 'manual',
    confidence: item.confidence ?? null,
    food_id: item.foodId ?? null,
    ai_grams: item.aiGrams ?? null,
  };
}
