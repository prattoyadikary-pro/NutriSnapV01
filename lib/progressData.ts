import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth';
import { localDayKey } from '@/lib/meals';
import type { DayIntake, WeightEntry } from '@/lib/progress';
import { requireSupabase } from '@/lib/supabase';

const weightListeners = new Set<() => void>();

/** Save a weigh-in for a day (replacing that day's), e.g. from the coach. Open screens refresh. */
export async function saveWeight(weightKg: number, date: Date = new Date()): Promise<void> {
  const { error } = await requireSupabase()
    .from('weight_logs')
    .upsert({ log_date: localDayKey(date), weight_kg: Math.round(weightKg * 10) / 10 }, { onConflict: 'user_id,log_date' });
  if (error) {
    console.warn('Saving weight failed', error);
    throw new Error("Couldn't save your weight. Check your internet connection and try again.");
  }
  weightListeners.forEach((l) => l());
}

/** All weigh-ins (public.weight_logs, one per day), oldest first. */
export function useWeights() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const { data, error: loadError } = await requireSupabase()
      .from('weight_logs')
      .select('log_date, weight_kg')
      .order('log_date', { ascending: true });
    if (loadError) {
      console.warn('Loading weights failed', loadError);
      setError("Couldn't load your weight history.");
    } else {
      setEntries((data ?? []).map((r: { log_date: string; weight_kg: number | string }) => ({ day: r.log_date, weightKg: Number(r.weight_kg) })));
      setError(null);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    // Loading data from the server when the user changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  // Reload when a weigh-in is saved elsewhere (the coach).
  useEffect(() => {
    const listener = () => void refresh();
    weightListeners.add(listener);
    return () => {
      weightListeners.delete(listener);
    };
  }, [refresh]);

  /** Save today's (or another day's) weight, replacing any weigh-in on that day. */
  const logWeight = useCallback(async (weightKg: number, date: Date = new Date()) => {
    const day = localDayKey(date);
    const { error: saveError } = await requireSupabase()
      .from('weight_logs')
      .upsert({ log_date: day, weight_kg: Math.round(weightKg * 10) / 10 }, { onConflict: 'user_id,log_date' });
    if (saveError) {
      console.warn('Saving weight failed', saveError);
      throw new Error("Couldn't save your weight. Check your internet connection and try again.");
    }
    setEntries((cur) => [...cur.filter((e) => e.day !== day), { day, weightKg: Math.round(weightKg * 10) / 10 }].sort((a, b) => a.day.localeCompare(b.day)));
  }, []);

  const deleteWeight = useCallback(async (day: string) => {
    const { error: deleteError } = await requireSupabase().from('weight_logs').delete().eq('log_date', day);
    if (deleteError) throw new Error("Couldn't delete that weigh-in. Please try again.");
    setEntries((cur) => cur.filter((e) => e.day !== day));
  }, []);

  return { entries, loading, error, refresh, logWeight, deleteWeight };
}

/** Daily calories and protein from meal totals over the last year (for the weekly chart and streak). */
export function useIntakeHistory(refreshKey: unknown) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [intake, setIntake] = useState<DayIntake[]>([]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const since = new Date();
    since.setDate(since.getDate() - 366);
    requireSupabase()
      .from('meals')
      .select('meal_date, total_calories, total_protein_g')
      .gte('meal_date', localDayKey(since))
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.warn('Loading intake history failed', error);
          return;
        }
        setIntake(
          (data ?? []).map((r: { meal_date: string; total_calories: number | string; total_protein_g: number | string }) => ({
            day: r.meal_date,
            calories: Number(r.total_calories),
            proteinG: Number(r.total_protein_g),
          })),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  return intake;
}
