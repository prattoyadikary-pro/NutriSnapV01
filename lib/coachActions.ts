/**
 * Carries out coach cards after the user taps Confirm / Log it, using the app's own code paths
 * (the same ones the screens use), then records the outcome on the card.
 * Nothing here runs without a tap: see app/(tabs)/coach.tsx.
 */
import { useCallback } from 'react';

import { useAuth } from '@/lib/auth';
import { rememberFact, resolveCard } from '@/lib/coach';
import { cardItemsToMeal, type Card } from '@/lib/coachFormat';
import { useFoodLog } from '@/lib/foodLog';
import { useI18n } from '@/lib/i18n';
import { localDayKey } from '@/lib/meals';
import { calculateTargets } from '@/lib/nutrition';
import { generatePlan } from '@/lib/plans';
import { useProfile } from '@/lib/profile';
import { saveWeight } from '@/lib/progressData';
import { normalizeSettings } from '@/lib/reminderPlan';
import { getReminderSettings, saveReminderSettings } from '@/lib/reminderSettings';
import { addWater } from '@/lib/water';
import { applyReminderChange } from '@/supabase/functions/coach-chat/cards';

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export type ActionOutcome = { ok: true; result: string } | { ok: false; error: string };

/** Short English record of what happened (kept with the chat so Peter knows). */
function describe(card: Card): string {
  if (card.kind === 'confirm') {
    switch (card.action) {
      case 'log_water':
        return `Logged ${card.payload.glasses} glass${card.payload.glasses === 1 ? '' : 'es'} of water`;
      case 'log_weight':
        return `Saved weight ${card.payload.weight_kg} kg`;
      case 'log_meal':
        return `Logged ${card.payload.meal_type} (~${card.payload.totals.calories} kcal)`;
      case 'set_reminder': {
        const c = card.payload;
        return `${c.enabled ? 'Turned on' : 'Turned off'} the ${c.target} reminder${c.time !== undefined ? ` at ${hhmm(c.time)}` : ''}`;
      }
      case 'create_meal_plan':
        return `Created a ${card.payload.days}-day meal plan`;
    }
  }
  if (card.kind === 'meal') return `Logged ${card.payload.name} as ${card.payload.meal_type} (~${card.payload.totals.calories} kcal)`;
  if (card.kind === 'scan') return `Logged the photographed meal (~${card.payload.totals.calories} kcal)`;
  return 'Done';
}

export function useCoachActions() {
  const { session } = useAuth();
  const { profile } = useProfile();
  const { addMeal } = useFoodLog();
  const { lang } = useI18n();

  /** Run a confirmed card. `mealType` overrides the type for meal/scan cards. */
  const perform = useCallback(
    async (card: Card, messageId: number | null, mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack'): Promise<ActionOutcome> => {
      try {
        // Memory is saved by the server (only it may write coach_memory); it also records the card.
        if (card.kind === 'memory') {
          if (messageId === null) throw new Error('Please wait a moment and try again.');
          await rememberFact(messageId, card.id, lang);
          return { ok: true, result: `Remembered: ${card.payload.fact}` };
        }
        if (card.kind === 'confirm') {
          switch (card.action) {
            case 'log_water':
              await addWater(localDayKey(new Date()), card.payload.glasses);
              break;
            case 'log_weight':
              await saveWeight(card.payload.weight_kg);
              break;
            case 'log_meal':
              await addMeal({ items: cardItemsToMeal(card.payload.items), mealType: card.payload.meal_type, source: 'manual' });
              break;
            case 'set_reminder': {
              if (!session) throw new Error('Please log in again.');
              const next = applyReminderChange(getReminderSettings(), card.payload, new Date().toISOString());
              saveReminderSettings(normalizeSettings(next));
              break;
            }
            case 'create_meal_plan': {
              if (!profile) throw new Error('Please finish your profile first.');
              await generatePlan(card.payload.days, card.payload.budget, calculateTargets(profile));
              break;
            }
          }
        } else if (card.kind === 'meal') {
          await addMeal({ items: cardItemsToMeal(card.payload.items), mealType: mealType ?? card.payload.meal_type, source: 'manual' });
        } else if (card.kind === 'scan') {
          await addMeal({ items: cardItemsToMeal(card.payload.items), mealType: mealType ?? 'snack', source: 'scan', photoPath: card.payload.photo_path });
        } else {
          return { ok: false, error: 'Nothing to do.' };
        }
        const result = describe(card);
        void resolveCard(messageId, card.id, 'confirmed', result);
        return { ok: true, result };
      } catch (e) {
        const error = e instanceof Error ? e.message : 'Something went wrong. Please try again.';
        void resolveCard(messageId, card.id, 'failed', error.slice(0, 120));
        return { ok: false, error };
      }
    },
    [addMeal, profile, session, lang],
  );

  const cancel = useCallback((card: Card, messageId: number | null) => {
    void resolveCard(messageId, card.id, 'cancelled');
  }, []);

  return { perform, cancel };
}
