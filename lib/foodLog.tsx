import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { localDayKey, sumItems, type MealItem, type MealType, type Totals } from '@/lib/meals';
import { deleteMealPhoto } from '@/lib/scan';

/** A meal the user logged. Stored on this phone for now. */
export type LoggedMeal = {
  id: string;
  day: string; // YYYY-MM-DD, local time
  mealType: MealType;
  items: MealItem[];
  createdAt: string;
  source: 'scan' | 'manual';
  /** Scanned meals: the photo in the private "meal-photos" bucket. */
  photoPath?: string;
};

const STORAGE_KEY = 'nutrisnap.foodlog.v1';
/** Keep about three months on the phone. */
const KEEP_DAYS = 90;

type FoodLogValue = {
  meals: LoggedMeal[];
  loading: boolean;
  addMeal: (meal: Omit<LoggedMeal, 'id' | 'createdAt' | 'day'> & { date?: Date }) => Promise<void>;
  removeMeal: (id: string) => Promise<void>;
  clearLog: () => Promise<void>;
};

const FoodLogContext = createContext<FoodLogValue | null>(null);

function prune(meals: LoggedMeal[]): LoggedMeal[] {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - KEEP_DAYS);
  const cutoffKey = localDayKey(cutoff);
  return meals.filter((m) => m.day >= cutoffKey);
}

export function FoodLogProvider({ children }: { children: ReactNode }) {
  const [meals, setMeals] = useState<LoggedMeal[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        setMeals(Array.isArray(parsed) ? prune(parsed as LoggedMeal[]) : []);
      })
      .catch(() => setMeals([]))
      .finally(() => setLoading(false));
  }, []);

  const persist = useCallback(async (next: LoggedMeal[]) => {
    setMeals(next);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const addMeal = useCallback<FoodLogValue['addMeal']>(
    async ({ date = new Date(), ...meal }) => {
      const entry: LoggedMeal = {
        ...meal,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        day: localDayKey(date),
        createdAt: date.toISOString(),
      };
      await persist(prune([...meals, entry]));
    },
    [meals, persist],
  );

  const removeMeal = useCallback(
    async (id: string) => {
      const photoPath = meals.find((m) => m.id === id)?.photoPath;
      await persist(meals.filter((m) => m.id !== id));
      // Don't keep the photo of a meal the user removed.
      if (photoPath) deleteMealPhoto(photoPath);
    },
    [meals, persist],
  );

  const clearLog = useCallback(async () => {
    setMeals([]);
    await AsyncStorage.removeItem(STORAGE_KEY);
  }, []);

  const value = useMemo(
    () => ({ meals, loading, addMeal, removeMeal, clearLog }),
    [meals, loading, addMeal, removeMeal, clearLog],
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
