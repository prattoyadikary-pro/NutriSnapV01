import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LoggedMeal } from '@/lib/mealRows';

/**
 * The last meals loaded from Supabase, kept on the phone per user, so Today can show them the moment the
 * app opens while the fresh copy loads. Supabase stays the source of truth: this is only a fast first paint.
 */
const PREFIX = 'nutrisnap.meals.cache.v1:';

const keyFor = (userId: string) => PREFIX + userId;

export async function readMealCache(userId: string): Promise<LoggedMeal[] | null> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (m): m is LoggedMeal => !!m && typeof m === 'object' && typeof (m as LoggedMeal).id === 'string' && Array.isArray((m as LoggedMeal).items),
    );
  } catch {
    return null;
  }
}

/** Saves in the background; a failure only means a slower next start. */
export function writeMealCache(userId: string, meals: LoggedMeal[]): void {
  AsyncStorage.setItem(keyFor(userId), JSON.stringify(meals)).catch(() => {});
}

export async function clearMealCache(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(keyFor(userId));
  } catch {
    // Nothing else to do.
  }
}
