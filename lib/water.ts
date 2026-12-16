import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/lib/auth';
import { requireSupabase } from '@/lib/supabase';

/** One glass, in ml. */
export const GLASS_ML = 250;
export const MAX_GLASSES = 40;

/** Glasses needed to reach a water goal (rounded up). */
export function glassesForGoal(goalMl: number): number {
  return Math.max(1, Math.ceil(goalMl / GLASS_ML));
}

// ---------------------------------------------------------------------------
// One shared store per day, so every screen (and the reminder sync) sees the same count,
// including glasses added from a notification's "Log a glass" button.
// ---------------------------------------------------------------------------

type DayState = { glasses: number; loading: boolean; error: string | null };
const EMPTY: DayState = { glasses: 0, loading: true, error: null };

const states = new Map<string, DayState>();
const listeners = new Set<() => void>();
/** Saves are sent one after another so they arrive in order. */
let saving: Promise<unknown> = Promise.resolve();

function set(day: string, patch: Partial<DayState>) {
  states.set(day, { ...(states.get(day) ?? EMPTY), ...patch });
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Glasses for a day as last loaded (0 if not loaded yet). */
export function waterGlassesFor(day: string): number {
  return states.get(day)?.glasses ?? 0;
}

/** Load (or reload) a day from Supabase. */
export async function reloadWater(day: string): Promise<void> {
  const { data, error } = await requireSupabase().from('water_logs').select('glasses').eq('log_date', day).maybeSingle();
  if (error) {
    console.warn('Loading water failed', error);
    set(day, { loading: false, error: "Couldn't load water." });
    return;
  }
  set(day, { glasses: (data as { glasses: number } | null)?.glasses ?? 0, loading: false, error: null });
}

/**
 * Add (or with a negative delta, remove) glasses. Uses the atomic add_water_glass function, so a tap
 * in the app and one on a notification never overwrite each other. Falls back to saving the whole
 * value if the database doesn't have that function yet.
 */
export async function addWater(day: string, delta: number): Promise<number> {
  const previous = waterGlassesFor(day);
  const optimistic = Math.max(0, Math.min(MAX_GLASSES, previous + delta));
  set(day, { glasses: optimistic, error: null });
  const run = saving.then(async () => {
    const supabase = requireSupabase();
    const rpc = await supabase.rpc('add_water_glass', { p_date: day, p_delta: delta });
    if (!rpc.error && typeof rpc.data === 'number') {
      set(day, { glasses: rpc.data, loading: false });
      return rpc.data;
    }
    // Function not deployed yet (PGRST202 / 42883): save the absolute value instead.
    if (rpc.error && !/PGRST202|42883|add_water_glass/i.test(`${rpc.error.code} ${rpc.error.message}`)) throw rpc.error;
    const target = waterGlassesFor(day);
    const { error } = await supabase
      .from('water_logs')
      .upsert({ log_date: day, glasses: target, glass_ml: GLASS_ML }, { onConflict: 'user_id,log_date' });
    if (error) throw error;
    return target;
  });
  saving = run.catch(() => undefined);
  try {
    return await run;
  } catch (e) {
    console.warn('Saving water failed', e);
    set(day, { glasses: Math.max(0, waterGlassesFor(day) - (optimistic - previous)), error: "Couldn't save. Check your internet connection." });
    throw e;
  }
}

/** Water for one day (key YYYY-MM-DD), saved in Supabase `water_logs`. Changes show at once. */
export function useWater(day: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const state = useSyncExternalStore(subscribe, () => states.get(day) ?? EMPTY);

  useEffect(() => {
    if (!userId) return;
    reloadWater(day);
    // Pick up glasses added from a notification while the app was in the background.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && reloadWater(day));
    return () => sub.remove();
  }, [day, userId]);

  const change = useCallback(
    (delta: number) => {
      const current = waterGlassesFor(day);
      if (Math.max(0, Math.min(MAX_GLASSES, current + delta)) === current) return;
      addWater(day, delta).catch(() => undefined);
    },
    [day],
  );

  return {
    glasses: state.glasses,
    loading: state.loading,
    error: state.error,
    addGlass: () => change(1),
    removeGlass: () => change(-1),
  };
}

/** Forget everything (on sign-out). */
export function clearWaterCache() {
  states.clear();
  listeners.forEach((l) => l());
}
