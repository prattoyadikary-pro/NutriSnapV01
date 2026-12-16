/**
 * Motivation data for the signed-in user: history from the motivation_stats RPC (or, if that isn't
 * deployed yet, the meals already on the phone), plus achievements and new-badge celebrations.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import { useFoodLog } from '@/lib/foodLog';
import { localDayKey } from '@/lib/meals';
import {
  currentStreak,
  earnedAchievements,
  healthScore,
  isLogged,
  levelFor,
  totalXp,
  type AchievementId,
  type BalanceTargets,
  type DaySummary,
  type HealthScore,
  type Streak,
} from '@/lib/motivation';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import { requireSupabase } from '@/lib/supabase';
import { glassesForGoal, useWater } from '@/lib/water';

export type Celebration = { kind: 'badge'; id: AchievementId } | { kind: 'level'; level: number };

type MotivationValue = {
  ready: boolean;
  days: DaySummary[];
  targets: BalanceTargets | null;
  streak: Streak;
  score: HealthScore | null;
  xp: number;
  level: ReturnType<typeof levelFor>;
  unlocked: Map<AchievementId, string>;
  celebrations: Celebration[];
  /** Dismiss the current celebration, or with `all`, every queued one. */
  dismissCelebration: (all?: boolean) => void;
  reload: () => void;
};

const MotivationContext = createContext<MotivationValue | null>(null);

const localKey = (userId: string) => `nutrisnap.achievements.v1.${userId}`;
const levelKey = (userId: string) => `nutrisnap.lastLevel.v1.${userId}`;

type RpcDay = { day: string; meals: number; scan_meals: number; plan_meals: number; calories: number; protein_g: number; fibre_g: number; foods: number; glasses: number };
type Stats = { days: DaySummary[]; distinctFoods: number; plansCreated: number };

function fromRpc(raw: { days?: RpcDay[]; distinct_foods?: number; plans_created?: number }): Stats {
  return {
    days: (raw.days ?? []).map((d) => ({
      day: d.day,
      meals: d.meals,
      scanMeals: d.scan_meals,
      planMeals: d.plan_meals,
      calories: Number(d.calories),
      proteinG: Number(d.protein_g),
      fibreG: Number(d.fibre_g),
      foods: d.foods,
      glasses: d.glasses,
    })),
    distinctFoods: raw.distinct_foods ?? 0,
    plansCreated: raw.plans_created ?? 0,
  };
}

export function MotivationProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const { profile } = useProfile();
  const { meals } = useFoodLog();
  const todayKey = localDayKey(new Date());
  const { glasses: todayGlasses } = useWater(todayKey);
  const [stats, setStats] = useState<Stats | null>(null);
  const [unlocked, setUnlocked] = useState<Map<AchievementId, string>>(new Map());
  const [unlockedLoaded, setUnlockedLoaded] = useState(false);
  const [celebrations, setCelebrations] = useState<Celebration[]>([]);
  const [tick, setTick] = useState(0);

  const targets = useMemo<BalanceTargets | null>(() => {
    if (!profile) return null;
    const t = calculateTargets(profile);
    return { proteinG: t.proteinG, fibreG: t.fibreG, waterGlasses: glassesForGoal(t.waterMl) };
  }, [profile]);

  // Load history (debounced: meals and water change in bursts).
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data, error } = await requireSupabase().rpc('motivation_stats', { p_from: '2000-01-01' });
      if (cancelled) return;
      if (!error && data) {
        setStats(fromRpc(data as Parameters<typeof fromRpc>[0]));
        return;
      }
      // Database function not there yet: use the meals on the phone (last 30 days).
      const byDay = new Map<string, DaySummary>();
      const allFoods = new Set<string>();
      for (const m of meals) {
        const d = byDay.get(m.day) ?? { day: m.day, meals: 0, scanMeals: 0, planMeals: 0, calories: 0, proteinG: 0, fibreG: 0, foods: 0, glasses: 0 };
        d.meals++;
        if (m.source === 'scan') d.scanMeals++;
        for (const i of m.items) {
          d.calories += i.calories;
          d.proteinG += i.proteinG;
          d.fibreG += i.fibreG;
          allFoods.add(i.name.trim().toLowerCase());
        }
        byDay.set(m.day, d);
      }
      for (const d of byDay.values()) {
        d.foods = new Set(meals.filter((m) => m.day === d.day).flatMap((m) => m.items.map((i) => i.name.trim().toLowerCase()))).size;
      }
      setStats({ days: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)), distinctFoods: allFoods.size, plansCreated: 0 });
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [userId, meals, todayGlasses, tick]);

  // Achievements already unlocked.
  useEffect(() => {
    setUnlocked(new Map());
    setUnlockedLoaded(false);
    setStats(null);
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const map = new Map<AchievementId, string>();
      try {
        const saved = JSON.parse((await AsyncStorage.getItem(localKey(userId))) ?? '{}') as Record<string, string>;
        for (const [k, v] of Object.entries(saved)) map.set(k as AchievementId, v);
      } catch {
        // ignore
      }
      const { data, error } = await requireSupabase().from('user_achievements').select('achievement, unlocked_at');
      if (!error && data) for (const r of data as { achievement: AchievementId; unlocked_at: string }[]) map.set(r.achievement, r.unlocked_at);
      if (cancelled) return;
      setUnlocked(map);
      setUnlockedLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Today: use the live water count so the score and streak react at once.
  const days = useMemo(() => {
    if (!stats) return [];
    const list = stats.days.filter((d) => d.day !== todayKey);
    const t = stats.days.find((d) => d.day === todayKey);
    const today = t ? { ...t, glasses: todayGlasses } : { day: todayKey, meals: 0, scanMeals: 0, planMeals: 0, calories: 0, proteinG: 0, fibreG: 0, foods: 0, glasses: todayGlasses };
    return isLogged(today) ? [...list, today] : list;
  }, [stats, todayKey, todayGlasses]);

  const streak = useMemo(() => currentStreak(days.filter(isLogged).map((d) => d.day), new Date()), [days]);
  const todaySummary = days.find((d) => d.day === todayKey);
  const score = useMemo(() => (targets && todaySummary ? healthScore(todaySummary, targets) : null), [targets, todaySummary]);
  const baseXp = useMemo(() => (targets ? totalXp(days, targets.waterGlasses, 0) : 0), [days, targets]);

  // New badges: celebrate once, remember on the server (and the phone as a backup).
  const checking = useRef(false);
  useEffect(() => {
    if (!userId || !stats || !targets || !unlockedLoaded || checking.current) return;
    const earned = earnedAchievements({ days, distinctFoods: stats.distinctFoods, plansCreated: stats.plansCreated, targets, today: new Date() }, baseXp);
    const fresh = [...earned].filter((id) => !unlocked.has(id));
    if (fresh.length === 0) return;
    checking.current = true;
    const now = new Date().toISOString();
    const next = new Map(unlocked);
    fresh.forEach((id) => next.set(id, now));
    setUnlocked(next);
    setCelebrations((c) => [...c, ...fresh.map((id) => ({ kind: 'badge' as const, id }))]);
    AsyncStorage.setItem(localKey(userId), JSON.stringify(Object.fromEntries(next))).catch(() => undefined);
    requireSupabase()
      .from('user_achievements')
      .upsert(
        fresh.map((achievement) => ({ achievement })),
        { onConflict: 'user_id,achievement', ignoreDuplicates: true },
      )
      .then(({ error }) => {
        if (error) console.warn('Saving achievements failed', error.message);
        checking.current = false;
      });
  }, [userId, stats, targets, unlockedLoaded, unlocked, days, baseXp]);

  const xp = baseXp + unlocked.size * 50;
  const level = levelFor(xp);

  // Level ups.
  useEffect(() => {
    if (!userId || !stats || !unlockedLoaded) return;
    AsyncStorage.getItem(levelKey(userId)).then((raw) => {
      const last = Number(raw ?? 0);
      if (level.level > last) {
        AsyncStorage.setItem(levelKey(userId), String(level.level)).catch(() => undefined);
        // No party for reaching level 1, or for catching up on first open.
        if (last > 0) setCelebrations((c) => [...c, { kind: 'level', level: level.level }]);
      }
    });
  }, [userId, stats, unlockedLoaded, level.level]);

  const dismissCelebration = useCallback((all?: boolean) => setCelebrations((c) => (all ? [] : c.slice(1))), []);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  const value = useMemo<MotivationValue>(
    () => ({ ready: !!stats, days, targets, streak, score, xp, level, unlocked, celebrations, dismissCelebration, reload }),
    [stats, days, targets, streak, score, xp, level, unlocked, celebrations, dismissCelebration, reload],
  );
  return <MotivationContext.Provider value={value}>{children}</MotivationContext.Provider>;
}

export function useMotivation(): MotivationValue {
  const ctx = useContext(MotivationContext);
  if (!ctx) throw new Error('useMotivation must be used inside <MotivationProvider>');
  return ctx;
}
