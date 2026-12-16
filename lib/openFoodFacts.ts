/**
 * Packaged-food search with Open Food Facts (https://world.openfoodfacts.org).
 *
 * Uses their full-text search service (search.openfoodfacts.org), which returns nutrition per
 * 100 g in the results. Search is rate-limited per user (about 10 searches a minute), so the
 * app only searches when the user asks (button or keyboard "search"), never while typing.
 *
 * Data © Open Food Facts contributors, under the Open Database License (ODbL). The Search
 * screen shows this attribution.
 */
import type { Per100 } from '@/lib/meals';

export const OFF_ATTRIBUTION = 'Packaged food data © Open Food Facts contributors (ODbL)';
const SEARCH_URL = 'https://search.openfoodfacts.org/search';
// Open Food Facts asks every app to identify itself.
const USER_AGENT = 'NutriSnap/1.0 (mobile app)';

export type OffProduct = {
  code: string;
  name: string;
  brand?: string;
  per100: Per100;
  serving?: { size: number; unit: string };
};

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Turn one search hit into a product we can log, or null if it has no usable nutrition. */
export function parseOffHit(raw: unknown): OffProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const hit = raw as Record<string, unknown>;
  const code = cleanText(hit.code, 64);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(code)) return null;
  const name = cleanText(hit.product_name, 120) || cleanText(hit.product_name_en, 120);
  if (!name) return null;

  const n = (hit.nutriments && typeof hit.nutriments === 'object' ? hit.nutriments : {}) as Record<string, unknown>;
  const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
  const calories = num(n['energy-kcal_100g']) ?? (kj !== undefined ? kj / 4.184 : undefined);
  if (calories === undefined || calories > 950) return null;
  const clamp = (v: number | undefined) => Math.min(v ?? 0, 100);
  const per100: Per100 = {
    calories: Math.round(calories),
    proteinG: clamp(num(n['proteins_100g'])),
    carbsG: clamp(num(n['carbohydrates_100g'])),
    fatG: clamp(num(n['fat_100g'])),
    fibreG: clamp(num(n['fiber_100g'])),
  };

  const brands = Array.isArray(hit.brands) ? hit.brands : typeof hit.brands === 'string' ? hit.brands.split(',') : [];
  const brand = brands
    .map((b) => cleanText(b, 60).replace(/^[a-z]{2}:/, ''))
    .find((b) => b.length > 0);

  const product: OffProduct = { code, name, per100 };
  if (brand) product.brand = brand;
  const servingGrams = num(hit.serving_quantity);
  const servingUnit = cleanText(hit.serving_quantity_unit, 10).toLowerCase() || 'g';
  if (servingGrams && servingGrams > 0 && servingGrams <= 2000 && (servingUnit === 'g' || servingUnit === 'ml')) {
    product.serving = { size: Math.round(servingGrams), unit: 'serving' };
  }
  return product;
}

export class OffError extends Error {}

/** Search packaged foods. Throws OffError with a friendly message on failure. */
export async function searchOpenFoodFacts(query: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  let res: Response;
  try {
    res = await fetch(`${SEARCH_URL}?q=${encodeURIComponent(q)}&page_size=20`, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new OffError("Can't reach Open Food Facts. Check your internet connection.");
  }
  if (res.status === 429 || res.status === 503) {
    throw new OffError('Too many searches for now. Please wait a minute and try again.');
  }
  if (!res.ok) throw new OffError("Packaged food search isn't working right now. Please try again later.");
  const body = (await res.json()) as { hits?: unknown };
  const hits = Array.isArray(body.hits) ? body.hits : [];
  const seen = new Set<string>();
  const products: OffProduct[] = [];
  for (const hit of hits) {
    const p = parseOffHit(hit);
    if (p && !seen.has(p.code)) {
      seen.add(p.code);
      products.push(p);
    }
  }
  return products;
}
