/**
 * Meal analysis results and logged meals. Pure functions only (unit-tested).
 */

export type MealItem = {
  name: string;
  /** Local name if there is one, e.g. "Bhat" for rice in Bangladesh. */
  localName?: string;
  /** Older meals: human portion text from the AI, e.g. "1 cup (~150 g)". */
  portion?: string;
  grams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  /** How sure the AI was about this item, 0 to 1. */
  confidence?: number;
};

export type MealAnalysis = {
  isFood: boolean;
  items: MealItem[];
  notes: string;
  /** Overall confidence: the weakest item decides. */
  confidence: 'low' | 'medium' | 'high';
  /** Free scans left today, if the server said. */
  scansLeft?: number;
};

export type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export type Totals = Pick<MealItem, 'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'fibreG'>;

export const MAX_ITEMS = 20;
/** Items below this confidence get a "please check" hint. */
export const LOW_CONFIDENCE = 0.5;
/** Upper bounds for one item, to drop nonsense numbers. */
const LIMITS = { grams: 3000, calories: 5000, macro: 500 };

function num(value: unknown, max: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function overallConfidence(items: Pick<MealItem, 'confidence'>[]): MealAnalysis['confidence'] {
  const scores = items.map((i) => i.confidence).filter((c): c is number => typeof c === 'number');
  if (scores.length === 0) return 'medium';
  const lowest = Math.min(...scores);
  if (lowest < LOW_CONFIDENCE) return 'low';
  if (lowest < 0.75) return 'medium';
  return 'high';
}

/**
 * Validate and clean the analysis returned by the server (supabase/functions/analyze-meal).
 * The server already validates Claude's JSON; this is a second line of defence: unknown
 * shapes become "not food", numbers are clamped, and calories are cross-checked against
 * the macros.
 */
export function parseMealAnalysis(raw: unknown): MealAnalysis {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS) : [];

  const items: MealItem[] = rawItems
    .map((r) => {
      const i = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
      const proteinG = num(i.protein_g ?? i.proteinG, LIMITS.macro);
      const carbsG = num(i.carbs_g ?? i.carbsG, LIMITS.macro);
      const fatG = num(i.fat_g ?? i.fatG, LIMITS.macro);
      let calories = num(i.calories, LIMITS.calories);
      // If the stated calories are far from what the macros imply, trust the macros.
      const fromMacros = proteinG * 4 + carbsG * 4 + fatG * 9;
      if (fromMacros > 0 && (calories === 0 || Math.abs(calories - fromMacros) / fromMacros > 0.25)) {
        calories = fromMacros;
      }
      const item: MealItem = {
        name: text(i.name, 80),
        grams: Math.round(num(i.grams, LIMITS.grams)),
        calories: Math.round(calories),
        proteinG: round1(proteinG),
        carbsG: round1(carbsG),
        fatG: round1(fatG),
        fibreG: round1(num(i.fibre_g ?? i.fiber_g ?? i.fibreG, LIMITS.macro)),
      };
      const localName = text(i.local_name ?? i.localName, 80);
      if (localName && localName.toLowerCase() !== item.name.toLowerCase()) item.localName = localName;
      const confidence = i.confidence;
      if (typeof confidence === 'number' && Number.isFinite(confidence)) {
        item.confidence = Math.round(Math.min(Math.max(confidence, 0), 1) * 100) / 100;
      }
      return item;
    })
    .filter((i) => i.name.length > 0);

  const result: MealAnalysis = {
    isFood: items.length > 0,
    items,
    notes: text(obj.note ?? obj.notes, 300),
    confidence: overallConfidence(items),
  };
  const scansLeft = obj.scans_left;
  if (typeof scansLeft === 'number' && Number.isInteger(scansLeft) && scansLeft >= 0) result.scansLeft = scansLeft;
  return result;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Scale an item to a different portion (e.g. 0.5 for half). */
export function scaleItem(item: MealItem, factor: number): MealItem {
  return {
    ...item,
    grams: Math.round(item.grams * factor),
    calories: Math.round(item.calories * factor),
    proteinG: round1(item.proteinG * factor),
    carbsG: round1(item.carbsG * factor),
    fatG: round1(item.fatG * factor),
    fibreG: round1(item.fibreG * factor),
  };
}

export function sumItems(items: Totals[]): Totals {
  const t = items.reduce(
    (acc, i) => ({
      calories: acc.calories + i.calories,
      proteinG: acc.proteinG + i.proteinG,
      carbsG: acc.carbsG + i.carbsG,
      fatG: acc.fatG + i.fatG,
      fibreG: acc.fibreG + i.fibreG,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 },
  );
  return {
    calories: Math.round(t.calories),
    proteinG: Math.round(t.proteinG),
    carbsG: Math.round(t.carbsG),
    fatG: Math.round(t.fatG),
    fibreG: Math.round(t.fibreG),
  };
}

/** Best guess at the meal from the time of day. */
export function mealTypeForTime(date: Date): MealType {
  const h = date.getHours();
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 16 && h < 18) return 'snack';
  if (h >= 18 && h < 23) return 'dinner';
  return 'snack';
}

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snack: 'Snack',
  dinner: 'Dinner',
};

/** Local calendar day as YYYY-MM-DD (not UTC, so late-night meals land on the right day). */
export function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
