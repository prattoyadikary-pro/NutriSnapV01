import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/lib/auth';
import { requireSupabase } from '@/lib/supabase';

/** One glass, in ml. */
export const GLASS_ML = 250;
export const MAX_GLASSES = 40;

/** Glasses needed to reach a water goal (rounded up). */
export function glassesForGoal(goalMl: number): number {
  return Math.max(1, Math.ceil(goalMl / GLASS_ML));
}

/** Water for one day (key YYYY-MM-DD), saved in Supabase `water_logs`. Changes show at once. */
export function useWater(day: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [glasses, setGlasses] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The value the server should end up with; saves are sent one after another.
  const latest = useRef(0);
  const saving = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    if (!userId) return;
    requireSupabase()
      .from('water_logs')
      .select('glasses')
      .eq('log_date', day)
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          console.warn('Loading water failed', loadError);
          setError("Couldn't load water.");
        } else {
          const n = (data as { glasses: number } | null)?.glasses ?? 0;
          latest.current = n;
          setGlasses(n);
          setError(null);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
      setLoading(true);
    };
  }, [day, userId]);

  const change = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(MAX_GLASSES, latest.current + delta));
      if (next === latest.current) return;
      const previous = latest.current;
      latest.current = next;
      setGlasses(next);
      setError(null);
      saving.current = saving.current.then(async () => {
        const { error: saveError } = await requireSupabase()
          .from('water_logs')
          .upsert({ log_date: day, glasses: latest.current, glass_ml: GLASS_ML }, { onConflict: 'user_id,log_date' });
        if (saveError) {
          console.warn('Saving water failed', saveError);
          latest.current = previous;
          setGlasses(previous);
          setError("Couldn't save. Check your internet connection.");
        }
      });
    },
    [day],
  );

  return { glasses, loading, error, addGlass: () => change(1), removeGlass: () => change(-1) };
}
