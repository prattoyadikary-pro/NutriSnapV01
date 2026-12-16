/**
 * Food choices for the Search food screen: the shared food database (public.foods), the
 * user's recent foods and favourites, and packaged foods from Open Food Facts.
 */
import { per100Of, roundGrams, withGrams, type MealItem, type MealItemSource, type Per100 } from '@/lib/meals';
import type { OffProduct } from '@/lib/openFoodFacts';
import { requireSupabase } from '@/lib/supabase';

/** One food the user can pick, whatever its source. */
export type FoodChoice = {
  /** 'db:<foods.id>', 'off:<barcode>' or 'recent:<name>' */
  key: string;
  name: string;
  localName?: string;
  brand?: string;
  per100: Per100;
  serving?: { size: number; unit: string };
  source: MealItemSource;
  foodId?: string;
  /** false for Bangladeshi estimates that haven't been checked yet */
  verified?: boolean;
  /** For recent foods: the amount eaten last time. */
  lastGrams?: number;
};

/** Only database and Open Food Facts foods can be starred (they have a stable id). */
export function canFavourite(choice: FoodChoice): boolean {
  return /^(db|off):[A-Za-z0-9-]{1,64}$/.test(choice.key);
}

/** Grams to start the serving picker with. */
export function defaultGrams(choice: FoodChoice): number {
  return roundGrams(choice.lastGrams ?? choice.serving?.size ?? 100);
}

/** The chosen food at a given weight, ready to add to a meal. */
export function choiceToItem(choice: FoodChoice, grams: number): MealItem {
  const base: MealItem = {
    name: choice.brand ? `${choice.name} (${choice.brand})` : choice.name,
    grams: 0,
    calories: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    fibreG: 0,
    per100: choice.per100,
    source: choice.source,
  };
  if (choice.localName) base.localName = choice.localName;
  if (choice.serving) base.serving = choice.serving;
  if (choice.foodId) base.foodId = choice.foodId;
  return withGrams(base, grams);
}

// ---------------------------------------------------------------------------
// Mapping (pure, tested)
// ---------------------------------------------------------------------------
type FoodRow = {
  id: string;
  name: string;
  local_names: string[] | null;
  serving_size: number | string | null;
  serving_unit: string | null;
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  fibre_g: number | string;
  verified?: boolean | null;
};

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

/** Prefer a Latin-script local name for display ("bhat" rather than "ভাত"). */
function displayLocalName(names: string[] | null | undefined, name: string): string | undefined {
  const list = (names ?? []).filter((x) => x && x.toLowerCase() !== name.toLowerCase());
  const latin = list.find((x) => /^[\x20-\x7e]+$/.test(x));
  const pick = latin ?? list[0];
  return pick ? pick.charAt(0).toUpperCase() + pick.slice(1) : undefined;
}

export function foodRowToChoice(row: FoodRow): FoodChoice {
  const choice: FoodChoice = {
    key: `db:${row.id}`,
    name: row.name,
    per100: {
      calories: n(row.calories),
      proteinG: n(row.protein_g),
      carbsG: n(row.carbs_g),
      fatG: n(row.fat_g),
      fibreG: n(row.fibre_g),
    },
    source: 'database',
    foodId: row.id,
    verified: row.verified !== false,
  };
  const local = displayLocalName(row.local_names, row.name);
  if (local) choice.localName = local;
  const size = n(row.serving_size);
  if (size > 0 && row.serving_unit) choice.serving = { size, unit: row.serving_unit };
  return choice;
}

export function offProductToChoice(p: OffProduct): FoodChoice {
  const choice: FoodChoice = { key: `off:${p.code}`, name: p.name, per100: p.per100, source: 'off' };
  if (p.brand) choice.brand = p.brand;
  if (p.serving) choice.serving = p.serving;
  return choice;
}

type RecentRow = {
  food_name: string;
  local_name: string | null;
  grams: number | string;
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  fibre_g: number | string;
  food_id: string | null;
  source: string | null;
};

/** Distinct foods from the user's latest meal items, newest first. */
export function recentRowsToChoices(rows: RecentRow[], max = 15): FoodChoice[] {
  const seen = new Set<string>();
  const out: FoodChoice[] = [];
  for (const r of rows) {
    const key = r.food_name.trim().toLowerCase();
    const grams = n(r.grams);
    if (!key || seen.has(key) || grams <= 0) continue;
    seen.add(key);
    const per100 = per100Of({
      name: r.food_name,
      grams,
      calories: n(r.calories),
      proteinG: n(r.protein_g),
      carbsG: n(r.carbs_g),
      fatG: n(r.fat_g),
      fibreG: n(r.fibre_g),
    });
    if (!per100) continue;
    const choice: FoodChoice = {
      key: r.food_id ? `db:${r.food_id}` : `recent:${key}`,
      name: r.food_name,
      per100,
      source: r.food_id ? 'database' : r.source === 'off' ? 'off' : 'manual',
      lastGrams: grams,
    };
    if (r.food_id) choice.foodId = r.food_id;
    if (r.local_name) choice.localName = r.local_name;
    out.push(choice);
    if (out.length >= max) break;
  }
  return out;
}

/** What we store in favorite_foods.food (a snapshot, so it shows without another lookup). */
export function choiceToSnapshot(c: FoodChoice): Record<string, unknown> {
  return {
    name: c.name,
    local_name: c.localName ?? null,
    brand: c.brand ?? null,
    per100: c.per100,
    serving: c.serving ?? null,
    source: c.source,
    food_id: c.foodId ?? null,
  };
}

export function snapshotToChoice(key: string, raw: unknown): FoodChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const p = (s.per100 && typeof s.per100 === 'object' ? s.per100 : null) as Record<string, unknown> | null;
  if (typeof s.name !== 'string' || !p) return null;
  const choice: FoodChoice = {
    key,
    name: s.name,
    per100: { calories: n(p.calories), proteinG: n(p.proteinG), carbsG: n(p.carbsG), fatG: n(p.fatG), fibreG: n(p.fibreG) },
    source: s.source === 'off' ? 'off' : 'database',
  };
  if (typeof s.local_name === 'string') choice.localName = s.local_name;
  if (typeof s.brand === 'string') choice.brand = s.brand;
  if (typeof s.food_id === 'string') choice.foodId = s.food_id;
  const sv = s.serving as Record<string, unknown> | null;
  if (sv && n(sv.size) > 0 && typeof sv.unit === 'string') choice.serving = { size: n(sv.size), unit: sv.unit };
  return choice;
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------
const FRIENDLY = "Couldn't load foods. Check your internet connection and try again.";

export async function searchFoodDatabase(query: string, countryCode: string | null): Promise<FoodChoice[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const { data, error } = await requireSupabase().rpc('search_foods', { q, p_country: countryCode, p_limit: 25 });
  if (error) {
    console.warn('search_foods failed', error);
    throw new Error(FRIENDLY);
  }
  return ((data ?? []) as FoodRow[]).map(foodRowToChoice);
}

export async function loadRecentFoods(): Promise<FoodChoice[]> {
  const { data, error } = await requireSupabase()
    .from('meal_items')
    .select('food_name, local_name, grams, calories, protein_g, carbs_g, fat_g, fibre_g, food_id, source')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    console.warn('Loading recent foods failed', error);
    throw new Error(FRIENDLY);
  }
  return recentRowsToChoices((data ?? []) as RecentRow[]);
}

export async function loadFavourites(): Promise<FoodChoice[]> {
  const { data, error } = await requireSupabase()
    .from('favorite_foods')
    .select('food_key, food')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    console.warn('Loading favourites failed', error);
    throw new Error(FRIENDLY);
  }
  return ((data ?? []) as { food_key: string; food: unknown }[])
    .map((r) => snapshotToChoice(r.food_key, r.food))
    .filter((c): c is FoodChoice => c !== null);
}

export async function setFavourite(choice: FoodChoice, on: boolean): Promise<void> {
  if (!canFavourite(choice)) return;
  const table = requireSupabase().from('favorite_foods');
  const { error } = on
    ? await table.upsert({ food_key: choice.key, food: choiceToSnapshot(choice) }, { onConflict: 'user_id,food_key', ignoreDuplicates: true })
    : await table.delete().eq('food_key', choice.key);
  if (error) {
    console.warn('Saving favourite failed', error);
    throw new Error("Couldn't update your favourites. Check your internet connection.");
  }
}
