/**
 * Meal analysis results and logged meals. Pure functions only (unit-tested).
 */

/** Nutrition per 100 g. */
export type Per100 = { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number };

export type MealItemSource = 'ai' | 'database' | 'manual' | 'off';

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
  /** Where the nutrition values came from. */
  source?: MealItemSource;
  /** public.foods id when the values came from the food database. */
  foodId?: string;
  /** Name of the database food the AI item was matched to. */
  matchedName?: string;
  /** Nutrition per 100 g, so changing the grams updates everything. */
  per100?: Per100;
  /** A typical serving, e.g. { size: 250, unit: 'plate' }. */
  serving?: { size: number; unit: string };
  /** The AI's own gram estimate (kept when the user changes the portion). */
  aiGrams?: number;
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
/** Items below this confidence get a "please check" warning. */
export const LOW_CONFIDENCE = 0.6;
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
  if (lowest < 0.8) return 'medium';
  return 'high';
}

/**
 * Validate and clean the analysis returned by the server (supabase/functions/analyze-meal).
 * The server already validates the AI's JSON; this is a second line of defence: unknown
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
      const fromDatabase = i.source === 'database';
      let calories = num(i.calories, LIMITS.calories);
      // If the AI's calories are far from what its macros imply, trust the macros.
      // (Database values are consistent already: keep them.)
      const fromMacros = proteinG * 4 + carbsG * 4 + fatG * 9;
      if (!fromDatabase && fromMacros > 0 && (calories === 0 || Math.abs(calories - fromMacros) / fromMacros > 0.25)) {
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
      item.source = fromDatabase ? 'database' : 'ai';
      if (item.grams > 0) item.aiGrams = item.grams;
      if (fromDatabase) {
        const per100 = parsePer100(i.per100);
        if (typeof i.food_id === 'string' && i.food_id) item.foodId = i.food_id;
        const matched = text(i.matched_name, 120);
        if (matched) item.matchedName = matched;
        if (per100) item.per100 = per100;
        const serving = parseServing(i.serving);
        if (serving) item.serving = serving;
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

function parsePer100(raw: unknown): Per100 | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const values = {
    calories: num(p.calories, 950),
    proteinG: num(p.protein_g ?? p.proteinG, 100),
    carbsG: num(p.carbs_g ?? p.carbsG, 100),
    fatG: num(p.fat_g ?? p.fatG, 100),
    fibreG: num(p.fibre_g ?? p.fibreG, 100),
  };
  return values.calories > 0 || values.proteinG + values.carbsG + values.fatG > 0 ? values : undefined;
}

function parseServing(raw: unknown): MealItem['serving'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  const size = num(s.size, LIMITS.grams);
  const unit = text(s.unit, 40);
  return size > 0 && unit ? { size, unit } : undefined;
}

/** Nutrition per 100 g: from the database, or worked out from the item's own numbers. */
export function per100Of(item: MealItem): Per100 | undefined {
  if (item.per100) return item.per100;
  if (!(item.grams > 0)) return undefined;
  const f = 100 / item.grams;
  return {
    calories: item.calories * f,
    proteinG: item.proteinG * f,
    carbsG: item.carbsG * f,
    fatG: item.fatG * f,
    fibreG: item.fibreG * f,
  };
}

/**
 * The same food at a different weight: every number is recalculated from the per-100 g values.
 * per100 is pinned on the result so repeated edits never drift from rounding.
 */
export function withGrams(item: MealItem, grams: number): MealItem {
  const g = Math.max(0, Math.min(Math.round(grams), LIMITS.grams));
  const per100 = per100Of(item);
  if (!per100) return { ...item, grams: g };
  const f = g / 100;
  return {
    ...item,
    per100,
    grams: g,
    calories: Math.round(per100.calories * f),
    proteinG: round1(per100.proteinG * f),
    carbsG: round1(per100.carbsG * f),
    fatG: round1(per100.fatG * f),
    fibreG: round1(per100.fibreG * f),
  };
}

/** Scale an item to a different portion (e.g. 0.5 for half). */
export function scaleItem(item: MealItem, factor: number): MealItem {
  return withGrams(item, item.grams * factor);
}

const NO_PLURAL = new Set(['g', 'ml', 'tsp', 'tbsp', 'oz']);
export function plural(unit: string, n: number): string {
  if (n <= 1 || NO_PLURAL.has(unit)) return unit;
  if (/(s|sh|ch|x)$/.test(unit)) return `${unit}es`;
  return `${unit}s`;
}

/** Round to a sensible step: whole grams for small amounts, 5 g otherwise. */
export function roundGrams(g: number): number {
  return g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5;
}

export type PortionPreset = { label: string; grams: number };

/**
 * Quick picks for a food: "½ plate / 1 plate / 2 plates" when we know the serving, otherwise
 * half, as photographed, and double the AI's estimate.
 */
export function portionPresets(item: MealItem): PortionPreset[] {
  if (item.serving) {
    const { size, unit } = item.serving;
    return [
      { label: `½ ${unit}`, grams: roundGrams(size / 2) },
      { label: `1 ${unit}`, grams: roundGrams(size) },
      { label: `2 ${plural(unit, 2)}`, grams: roundGrams(size * 2) },
    ];
  }
  const base = item.aiGrams ?? item.grams;
  if (!(base > 0)) return [];
  return [
    { label: 'Half', grams: roundGrams(base / 2) },
    { label: item.aiGrams ? 'As photographed' : 'Original', grams: roundGrams(base) },
    { label: 'Double', grams: roundGrams(base * 2) },
  ];
}

/** Slider range and +/- step for an item, based on its original size. */
export function portionRange(item: MealItem): { max: number; step: number } {
  const base = Math.max(item.aiGrams ?? 0, item.serving?.size ?? 0, item.grams, 20);
  const step = Math.max(5, roundGrams(base * 0.1));
  const max = Math.min(LIMITS.grams, Math.max(Math.ceil((base * 3) / step) * step, item.grams));
  return { max, step };
}

/** Text shown under an item's name, e.g. "1 plate · 250 g". */
export function describePortion(item: MealItem): string {
  if (item.serving) {
    const n = item.grams / item.serving.size;
    const nice = Math.abs(n - Math.round(n * 2) / 2) < 0.05 ? Math.round(n * 2) / 2 : null;
    if (nice !== null && nice > 0) {
      const count = nice === 0.5 ? '½' : Number.isInteger(nice) ? String(nice) : `${Math.floor(nice)}½`;
      return `${count} ${plural(item.serving.unit, nice)} · ${item.grams} g`;
    }
  }
  return item.portion && item.grams === item.aiGrams ? item.portion : `${item.grams} g`;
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
