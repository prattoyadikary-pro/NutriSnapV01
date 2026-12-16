// Checks the AI's meal analysis before it is sent to the app.
// Pure TypeScript (no Deno or npm imports) so it can be unit-tested with jest:
// see lib/__tests__/analyzeMealValidate.test.ts.

export type AnalyzedItem = {
  name: string;
  local_name: string | null;
  grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  confidence: number;
};

export type MealAnalysisResult = {
  items: AnalyzedItem[];
  note: string;
};

export type ValidationResult = { ok: true; value: MealAnalysisResult } | { ok: false; reason: string };

export const MAX_ITEMS = 20;
const MAX_NAME = 80;
const MAX_NOTE = 300;
const NUMBER_LIMITS = {
  grams: 3000,
  calories: 5000,
  protein_g: 500,
  carbs_g: 500,
  fat_g: 500,
  fibre_g: 200,
  confidence: 1,
} as const;

const ITEM_KEYS = ['name', 'local_name', ...Object.keys(NUMBER_LIMITS)] as const;
const TOP_KEYS = ['items', 'note'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extraKeys(obj: Record<string, unknown>, allowed: readonly string[]): string[] {
  return Object.keys(obj).filter((k) => !allowed.includes(k));
}

/** Parse the model's text reply as JSON, tolerating a ```json code fence around it. */
export function parseModelText(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

/** Strictly check the shape and ranges of an analysis. Never trust model output. */
export function validateAnalysis(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) return { ok: false, reason: 'not an object' };
  const extraTop = extraKeys(raw, TOP_KEYS);
  if (extraTop.length) return { ok: false, reason: `unexpected keys: ${extraTop.join(', ')}` };

  if (!Array.isArray(raw.items)) return { ok: false, reason: 'items must be an array' };
  if (raw.items.length > MAX_ITEMS) return { ok: false, reason: `more than ${MAX_ITEMS} items` };
  if (typeof raw.note !== 'string') return { ok: false, reason: 'note must be a string' };
  if (raw.note.length > MAX_NOTE) return { ok: false, reason: 'note too long' };

  const items: AnalyzedItem[] = [];
  for (const [index, rawItem] of raw.items.entries()) {
    const where = `items[${index}]`;
    if (!isPlainObject(rawItem)) return { ok: false, reason: `${where} is not an object` };
    const extra = extraKeys(rawItem, ITEM_KEYS);
    if (extra.length) return { ok: false, reason: `${where} has unexpected keys: ${extra.join(', ')}` };

    const name = typeof rawItem.name === 'string' ? rawItem.name.trim() : '';
    if (name.length < 1 || name.length > MAX_NAME) return { ok: false, reason: `${where}.name is invalid` };

    let localName: string | null = null;
    if (rawItem.local_name !== null && rawItem.local_name !== undefined) {
      if (typeof rawItem.local_name !== 'string' || rawItem.local_name.length > MAX_NAME) {
        return { ok: false, reason: `${where}.local_name is invalid` };
      }
      localName = rawItem.local_name.trim() || null;
    }

    const numbers = {} as Record<keyof typeof NUMBER_LIMITS, number>;
    for (const [key, max] of Object.entries(NUMBER_LIMITS) as [keyof typeof NUMBER_LIMITS, number][]) {
      const value = rawItem[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
        return { ok: false, reason: `${where}.${key} must be a number from 0 to ${max}` };
      }
      numbers[key] = value;
    }

    items.push({ name, local_name: localName, ...numbers });
  }

  return { ok: true, value: { items, note: raw.note.trim() } };
}
