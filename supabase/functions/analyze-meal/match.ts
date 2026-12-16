// Combines the AI's items with food database matches (public.match_foods).
// Pure TypeScript (no Deno APIs) so jest can test it.
//
// When an item matches a food in the database, we keep the AI's name and gram estimate but
// take the nutrition per 100 g from the database, which is more reliable than the AI's guess.
import type { AnalyzedItem } from './validate.ts';

export type Per100 = { calories: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number };

/** One row returned by public.match_foods. Numbers may arrive as strings (Postgres numeric). */
export type FoodMatchRow = {
  idx: number;
  food_id: string;
  name: string;
  serving_size: number | string | null;
  serving_unit: string | null;
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  fibre_g: number | string;
  score?: number | string;
};

export type ResultItem = AnalyzedItem & {
  source: 'ai' | 'database';
  food_id: string | null;
  /** Name of the database food used for the nutrition values. */
  matched_name: string | null;
  /** Nutrition per 100 g from the database (null when not matched). */
  per100: Per100 | null;
  /** A typical serving from the database, e.g. { size: 250, unit: 'plate' }. */
  serving: { size: number; unit: string } | null;
};

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

function toPer100(row: FoodMatchRow): Per100 | null {
  const p = {
    calories: num(row.calories),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    fibre_g: num(row.fibre_g),
  };
  return Object.values(p).every(Number.isFinite) ? p : null;
}

export function applyMatches(items: AnalyzedItem[], rows: FoodMatchRow[] | null | undefined): ResultItem[] {
  const byIdx = new Map<number, FoodMatchRow>();
  for (const row of rows ?? []) {
    const idx = Number(row.idx);
    if (Number.isInteger(idx) && !byIdx.has(idx)) byIdx.set(idx, row);
  }

  return items.map((item, i): ResultItem => {
    const unmatched: ResultItem = {
      ...item,
      source: 'ai',
      food_id: null,
      matched_name: null,
      per100: null,
      serving: null,
    };
    const row = byIdx.get(i);
    if (!row || typeof row.food_id !== 'string') return unmatched;
    const per100 = toPer100(row);
    // Without a gram estimate we can't scale database values: keep the AI's numbers.
    if (!per100 || !(item.grams > 0)) return unmatched;

    const f = item.grams / 100;
    const size = num(row.serving_size);
    return {
      ...item,
      calories: Math.round(per100.calories * f),
      protein_g: round1(per100.protein_g * f),
      carbs_g: round1(per100.carbs_g * f),
      fat_g: round1(per100.fat_g * f),
      fibre_g: round1(per100.fibre_g * f),
      source: 'database',
      food_id: row.food_id,
      matched_name: typeof row.name === 'string' ? row.name : null,
      per100,
      serving: Number.isFinite(size) && size > 0 && row.serving_unit ? { size, unit: row.serving_unit } : null,
    };
  });
}
