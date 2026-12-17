// Backup Gemini key: when the main key is used up (quota or rate limit), the same request is sent once more
// with GEMINI2_API_KEY, if that secret is set. Used by analyze-meal and generate-plan.
//
// After a "used up" answer the main key is skipped for a while (per running function instance), so users
// don't wait on a key that will just say no again. Daily quota: until the next reset; otherwise a minute.

const BACKUP_SECRET = 'GEMINI2_API_KEY';
const SHORT_COOLDOWN_MS = 60_000;

/** key → time (ms) until which it is skipped. */
const restingUntil = new Map<string, number>();

/** Whether a Gemini answer means "this key has no quota left right now". */
export function isUsedUp(status: number, detail: string): boolean {
  if (status === 429) return true;
  return status === 403 && /quota|billing|free tier is not available|RESOURCE_EXHAUSTED/i.test(detail);
}

/** How long to rest a used-up key: daily limits until Google's reset (midnight Pacific), else a minute. */
export function restFor(detail: string, now = Date.now()): number {
  if (!/per ?day|PerDay|daily/i.test(detail)) return SHORT_COOLDOWN_MS;
  // Midnight in America/Los_Angeles; 8 h after midnight UTC is close enough (7 h in summer: resting an hour longer is fine).
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (d.getUTCHours() >= 8 ? 1 : 0), 8);
  return Math.max(SHORT_COOLDOWN_MS, next - now);
}

/**
 * Sends a Gemini request with the main key, or the backup key when the main one is used up.
 * `send` makes the actual fetch with the key it is given. Returns the last response either way.
 */
export async function sendWithBackupKey(mainKey: string, send: (key: string) => Promise<Response>): Promise<Response> {
  // globalThis so the app's type-check (which imports this in tests) doesn't need Deno types.
  const backup = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env.get(BACKUP_SECRET);
  const keys = [mainKey, ...(backup && backup !== mainKey ? [backup] : [])];
  const now = Date.now();
  const ready = keys.filter((k) => (restingUntil.get(k) ?? 0) <= now);
  // If every key is resting, try them anyway (the quota may have come back early).
  const order = ready.length ? ready : keys;

  let res: Response | null = null;
  for (let i = 0; i < order.length; i++) {
    const key = order[i];
    res = await send(key);
    if (res.ok || i === order.length - 1) return res;
    const detail = await res.clone().text();
    if (!isUsedUp(res.status, detail)) return res;
    restingUntil.set(key, Date.now() + restFor(detail));
    console.warn(`Gemini key ${key === mainKey ? 'main' : 'backup'} is used up (${res.status}); trying the ${key === mainKey ? 'backup' : 'main'} key.`);
  }
  return res as Response;
}

// ---------------------------------------------------------------------------
// Backup model: when the main model is overloaded ("high demand", 503) or rate limited, try another one.
// ---------------------------------------------------------------------------

/** A current, stable Gemini model (checked on Google's model list, Dec 2026). Override with GEMINI_FALLBACK_MODEL. */
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

/** Whether Gemini is too busy for this request right now (worth trying another model). */
export function isBusy(status: number): boolean {
  return status === 429 || status === 500 || status === 503;
}

/** The model to try when `model` is busy, or null if it would be the same one. */
export function fallbackModel(model: string): string | null {
  const env = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env;
  const fallback = env?.get('GEMINI_FALLBACK_MODEL') || DEFAULT_FALLBACK_MODEL;
  return fallback && fallback !== model ? fallback : null;
}
