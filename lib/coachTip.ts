/**
 * Peter's daily tip for the Today screen: at most one a day (the server enforces it too), cached
 * on the phone, can be dismissed for the day or switched off in the coach menu. Failures are
 * silent: no tip simply means no card.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth';
import { fetchDailyTip } from '@/lib/coach';
import { localDayKey } from '@/lib/meals';

const KEY = 'nutrisnap.coach.tip.v1';
const SETTING_KEY = 'nutrisnap.coach.tipsOn.v1';

type Cached = { userId: string; day: string; lang: string; tip: string | null; dismissed: boolean };

let tipsOn = true;
const listeners = new Set<(v: boolean) => void>();
AsyncStorage.getItem(SETTING_KEY)
  .then((v) => {
    tipsOn = v !== '0';
    listeners.forEach((l) => l(tipsOn));
  })
  .catch(() => undefined);

/** The "Daily tips on Today" setting (on by default). */
export function useTipsSetting() {
  const [on, setOn] = useState(tipsOn);
  useEffect(() => {
    listeners.add(setOn);
    return () => {
      listeners.delete(setOn);
    };
  }, []);
  const set = useCallback((v: boolean) => {
    tipsOn = v;
    listeners.forEach((l) => l(v));
    AsyncStorage.setItem(SETTING_KEY, v ? '1' : '0').catch(() => undefined);
  }, []);
  return [on, set] as const;
}

// One server request per app session at most, even if Today re-renders or remounts.
let requested: string | null = null;

export function useDailyTip(lang: 'en' | 'bn') {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [on] = useTipsSetting();
  const [tip, setTip] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !on) return;
    let cancelled = false;
    const day = localDayKey(new Date());
    const key = `${userId}:${day}:${lang}`;
    (async () => {
      const raw = await AsyncStorage.getItem(KEY).catch(() => null);
      const cached = raw ? (JSON.parse(raw) as Cached) : null;
      if (cached && cached.userId === userId && cached.day === day && cached.lang === lang) {
        if (!cancelled) setTip(cached.dismissed ? null : cached.tip);
        return;
      }
      if (requested === key) return;
      requested = key;
      const res = await fetchDailyTip(lang);
      // Keep "no tip today" too, unless it was a temporary failure (then try again next launch).
      if (!res.retry) await AsyncStorage.setItem(KEY, JSON.stringify({ userId, day, lang, tip: res.tip, dismissed: false } satisfies Cached)).catch(() => undefined);
      if (!cancelled) setTip(res.tip);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, on, lang]);

  const dismiss = useCallback(async () => {
    setTip(null);
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    if (raw) await AsyncStorage.setItem(KEY, JSON.stringify({ ...(JSON.parse(raw) as Cached), dismissed: true })).catch(() => undefined);
  }, []);

  return { tip: on ? tip : null, dismiss };
}
