import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import { localDayKey, sumItems, type MealItem, type MealType, type Totals } from '@/lib/meals';
import { clearMealCache, readMealCache, writeMealCache } from '@/lib/mealCache';
import { MEAL_SELECT, mealItemToRow, rowToLoggedMeal, type LoggedMeal, type MealRow } from '@/lib/mealRows';
import { deleteMealPhoto } from '@/lib/scan';
import { requireSupabase } from '@/lib/supabase';

export type { LoggedMeal } from '@/lib/mealRows';

/** Meals used to be stored only on the phone under this key; they are uploaded once, then removed. */
const LEGACY_STORAGE_KEY = 'nutrisnap.foodlog.v1';
/** How far back the app loads meals. */
export const LOAD_DAYS = 30;

export type NewMeal = {
  items: MealItem[];
  mealType: MealType;
  /** 'plan' = logged from a meal plan (earns plan XP). */
  source: 'scan' | 'manual' | 'plan';
  photoPath?: string;
  date?: Date;
};

type FoodLogValue = {
  meals: LoggedMeal[];
  loading: boolean;
  /** Set when the last load failed (e.g. no internet). */
  error: string | null;
  refresh: () => Promise<void>;
  addMeal: (meal: NewMeal) => Promise<void>;
  /** Change a meal's type and replace its items. */
  updateMeal: (id: string, mealType: MealType, items: MealItem[]) => Promise<void>;
  removeMeal: (id: string) => Promise<void>;
  clearLog: () => Promise<void>;
};

const FoodLogContext = createContext<FoodLogValue | null>(null);

const OFFLINE_MESSAGE = "Couldn't load your meals. Check your internet connection and try again.";

function isNetworkError(e: unknown): boolean {
  return e instanceof Error && /network|fetch/i.test(e.message);
}

async function insertMeal(meal: NewMeal): Promise<string> {
  const date = meal.date ?? new Date();
  const { data, error } = await requireSupabase().rpc('log_meal', {
    p_meal: {
      meal_date: localDayKey(date),
      meal_type: meal.mealType,
      photo_path: meal.photoPath ?? null,
      created_at: date.toISOString(),
      source: meal.source,
    },
    p_items: meal.items.map(mealItemToRow),
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/** Only one upload at a time, even if loading is triggered twice. */
let legacyUpload: Promise<void> | null = null;
function uploadLegacyMeals(): Promise<void> {
  legacyUpload ??= doUploadLegacyMeals().finally(() => {
    legacyUpload = null;
  });
  return legacyUpload;
}

/** Upload meals saved on this phone by older versions of the app, then forget them. */
async function doUploadLegacyMeals(): Promise<void> {
  const raw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
  if (!raw) return;
  let legacy: unknown;
  try {
    legacy = JSON.parse(raw);
  } catch {
    legacy = [];
  }
  const meals = Array.isArray(legacy) ? (legacy as Partial<LoggedMeal>[]) : [];
  // Upload one at a time and save progress, so a failure halfway never uploads a meal twice.
  for (let i = 0; i < meals.length; i++) {
    const m = meals[i];
    if (!m || !Array.isArray(m.items) || m.items.length === 0 || !m.mealType) continue;
    await insertMeal({
      items: m.items,
      mealType: m.mealType,
      source: m.source === 'scan' ? 'scan' : 'manual',
      photoPath: m.photoPath,
      date: m.createdAt ? new Date(m.createdAt) : undefined,
    });
    await AsyncStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(meals.slice(i + 1)));
  }
  await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
}

export function FoodLogProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [meals, setMeals] = useState<LoggedMeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ignore results from a load started for a different user.
  const loadFor = useRef<string | null>(null);
  // The user whose meals came fresh from Supabase (not just from the phone's cache).
  const freshFor = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    loadFor.current = userId;
    if (!userId) {
      setMeals([]);
      setLoading(false);
      return;
    }
    setError(null);
    try {
      try {
        await uploadLegacyMeals();
      } catch (e) {
        // Keep them on the phone and try again next time.
        console.warn('Could not upload meals saved on this phone yet', e);
      }
      const since = new Date();
      since.setDate(since.getDate() - LOAD_DAYS);
      const { data, error: loadError } = await requireSupabase()
        .from('meals')
        .select(MEAL_SELECT)
        .eq('user_id', userId)
        .gte('meal_date', localDayKey(since))
        .order('created_at', { ascending: true });
      if (loadError) throw new Error(loadError.message);
      if (loadFor.current === userId) {
        freshFor.current = userId;
        setMeals(((data ?? []) as MealRow[]).map(rowToLoggedMeal));
      }
    } catch (e) {
      console.warn('Loading meals failed', e);
      if (loadFor.current === userId) setError(OFFLINE_MESSAGE);
    } finally {
      if (loadFor.current === userId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setLoading(true);
    setMeals([]);
    // Show the meals saved on the phone straight away, unless the fresh copy is already here.
    if (userId) {
      readMealCache(userId).then((cached) => {
        if (cached && loadFor.current === userId && freshFor.current !== userId) {
          setMeals(cached);
          setLoading(false);
        }
      });
    }
    refresh();
  }, [refresh, userId]);

  // Keep the phone's copy up to date after every fresh load and every change.
  useEffect(() => {
    if (userId && freshFor.current === userId) writeMealCache(userId, meals);
  }, [userId, meals]);

  // Signing out (or switching accounts) removes the previous user's copy from the phone.
  const previousUser = useRef(userId);
  useEffect(() => {
    const previous = previousUser.current;
    previousUser.current = userId;
    if (previous && previous !== userId) {
      freshFor.current = null;
      clearMealCache(previous);
    }
  }, [userId]);

  const addMeal = useCallback(
    async (meal: NewMeal) => {
      if (!userId) throw new Error('Please log in again to save meals.');
      try {
        await insertMeal(meal);
      } catch (e) {
        console.warn('Saving meal failed', e);
        throw new Error(
          isNetworkError(e)
            ? "Couldn't save the meal. Check your internet connection and try again."
            : "Couldn't save the meal. Please try again.",
        );
      }
      await refresh();
    },
    [userId, refresh],
  );

  const updateMeal = useCallback(
    async (id: string, mealType: MealType, items: MealItem[]) => {
      const { error: updateError } = await requireSupabase().rpc('update_meal', {
        p_meal_id: id,
        p_meal_type: mealType,
        p_items: items.map(mealItemToRow),
      });
      if (updateError) {
        console.warn('Updating meal failed', updateError);
        throw new Error(
          isNetworkError(new Error(updateError.message))
            ? "Couldn't save your changes. Check your internet connection and try again."
            : "Couldn't save your changes. Please try again.",
        );
      }
      // Show the change straight away, then reload to match the server.
      setMeals((current) => current.map((m) => (m.id === id ? { ...m, mealType, items } : m)));
      refresh();
    },
    [refresh],
  );

  const removeMeal = useCallback(
    async (id: string) => {
      const meal = meals.find((m) => m.id === id);
      const { error: deleteError } = await requireSupabase().from('meals').delete().eq('id', id);
      if (deleteError) {
        console.warn('Removing meal failed', deleteError);
        throw new Error("Couldn't remove the meal. Check your internet connection and try again.");
      }
      setMeals((current) => current.filter((m) => m.id !== id));
      // Don't keep the photo of a meal the user removed.
      if (meal?.photoPath) deleteMealPhoto(meal.photoPath);
    },
    [meals],
  );

  /** After the account is deleted (the server already removed the meals). */
  const clearLog = useCallback(async () => {
    setMeals([]);
    freshFor.current = null;
    if (userId) await clearMealCache(userId);
    await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
  }, [userId]);

  const value = useMemo(
    () => ({ meals, loading, error, refresh, addMeal, updateMeal, removeMeal, clearLog }),
    [meals, loading, error, refresh, addMeal, updateMeal, removeMeal, clearLog],
  );
  return <FoodLogContext.Provider value={value}>{children}</FoodLogContext.Provider>;
}

export function useFoodLog(): FoodLogValue {
  const ctx = useContext(FoodLogContext);
  if (!ctx) throw new Error('useFoodLog must be used inside <FoodLogProvider>');
  return ctx;
}

/** Meals and totals for one day (default today). */
export function useDayLog(date: Date = new Date()): { meals: LoggedMeal[]; totals: Totals } {
  const { meals } = useFoodLog();
  const day = localDayKey(date);
  return useMemo(() => {
    const dayMeals = meals.filter((m) => m.day === day);
    return { meals: dayMeals, totals: sumItems(dayMeals.flatMap((m) => m.items)) };
  }, [meals, day]);
}
