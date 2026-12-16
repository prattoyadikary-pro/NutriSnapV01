import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { useDayLog } from '@/lib/foodLog';
import { useLang } from '@/lib/i18n';
import { cancelAllReminders, markNavigationGone, markNavigationReady, setTodayState, syncReminders } from '@/lib/notify';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import type { TodayState } from '@/lib/reminderPlan';
import { resetReminderSettings, useReminderSettings } from '@/lib/reminderSettings';
import { clearWaterCache, glassesForGoal, useWater } from '@/lib/water';
import { localDayKey } from '@/lib/meals';

/**
 * Keeps the phone's scheduled reminders up to date (renders nothing). Re-plans when the app opens,
 * when settings or the language change, and when today's meals or water change (for the smart options).
 */
export function ReminderSync() {
  const lang = useLang();
  const { settings } = useReminderSettings();
  const { profile } = useProfile();
  const [now, setNow] = useState(() => new Date());
  const { meals } = useDayLog(now);
  const { glasses } = useWater(localDayKey(now));
  const goal = profile ? glassesForGoal(calculateTargets(profile).waterMl) : 8;

  const loggedKey = meals.map((m) => m.mealType).sort().join(',');
  const state = useMemo<TodayState>(() => {
    const types = loggedKey ? loggedKey.split(',') : [];
    return {
      loggedMealTypes: new Set(types.filter((x): x is 'breakfast' | 'lunch' | 'dinner' => x === 'breakfast' || x === 'lunch' || x === 'dinner')),
      snacksLogged: types.filter((x) => x === 'snack').length,
      waterGoalReached: glasses >= goal,
    };
  }, [loggedKey, glasses, goal]);

  useEffect(() => {
    markNavigationReady();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setNow(new Date()));
    return () => {
      sub.remove();
      markNavigationGone();
      // Signed out: no reminders for someone who isn't here, and nothing left over for the next account.
      cancelAllReminders().catch(() => undefined);
      resetReminderSettings();
      clearWaterCache();
    };
  }, []);

  useEffect(() => {
    setTodayState(state);
    const timer = setTimeout(() => {
      syncReminders(settings, state, lang).catch((e) => console.warn('Scheduling reminders failed', e));
    }, 800);
    return () => clearTimeout(timer);
  }, [settings, state, lang, now]);

  return null;
}
