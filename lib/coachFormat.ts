/** Pure helpers for the coach chat (tested in lib/__tests__/coachChat.test.ts). */
import type { MealItem } from '@/lib/meals';
import type { Card, CardItem } from '@/supabase/functions/coach-chat/cards';

export type { Card, CardItem, CardStatus, Place } from '@/supabase/functions/coach-chat/cards';

export type CoachEvent =
  | { type: 'text'; text: string }
  | { type: 'card'; card: Card }
  | { type: 'done'; remaining: number | null; messageId: number | null; userMessageId?: number | null; attachmentCard?: Card }
  | { type: 'limit'; message: string }
  /** The coach isn't available for this account (under 18). */
  | { type: 'unavailable'; message: string }
  | { type: 'error'; message: string };

/** A coach card's food items as app meal items (keeps the database link so portions still scale). */
export function cardItemsToMeal(items: CardItem[]): MealItem[] {
  return items.map((i) => ({
    name: i.name,
    ...(i.local_name ? { localName: i.local_name } : {}),
    grams: i.grams,
    calories: i.calories,
    proteinG: i.protein_g,
    carbsG: i.carbs_g,
    fatG: i.fat_g,
    fibreG: i.fibre_g,
    source: i.source,
    ...(i.food_id ? { foodId: i.food_id } : {}),
    ...(i.per100 ? { per100: { calories: i.per100.calories, proteinG: i.per100.protein_g, carbsG: i.per100.carbs_g, fatG: i.per100.fat_g, fibreG: i.per100.fibre_g } } : {}),
    ...(i.serving ? { serving: i.serving } : {}),
  }));
}

/** App meal items → the plain shape the coach expects for an attached photo. */
export function mealToCardItems(items: MealItem[]) {
  return items.slice(0, 15).map((i) => ({
    name: i.name,
    local_name: i.localName ?? null,
    grams: Math.max(1, Math.round(i.grams)),
    calories: Math.round(i.calories),
    protein_g: Math.round(i.proteinG * 10) / 10,
    carbs_g: Math.round(i.carbsG * 10) / 10,
    fat_g: Math.round(i.fatG * 10) / 10,
    fibre_g: Math.round(i.fibreG * 10) / 10,
  }));
}

export type QuickReplyKey =
  | 'breakfast'
  | 'lunch'
  | 'dinner'
  | 'snack'
  | 'howToday'
  | 'howWeek'
  | 'sweet'
  | 'nearby'
  | 'water'
  | 'protein'
  | 'plan'
  | 'sleep';

/**
 * Up to 4 quick replies for the current time and the user's day. Kind by design: nothing about
 * "too much" — over target suggests a light, satisfying next meal instead.
 */
export function quickReplies(hour: number, day: { meals: number; glasses: number; waterGoal: number; proteinShare: number | null }): QuickReplyKey[] {
  const out: QuickReplyKey[] = [];
  if (hour >= 5 && hour < 10) out.push('breakfast');
  else if (hour >= 10 && hour < 15) out.push('lunch');
  else if (hour >= 15 && hour < 18) out.push('snack');
  else if (hour >= 18 && hour < 22) out.push('dinner');
  else out.push('sleep');
  out.push(day.meals > 0 ? 'howToday' : 'howWeek');
  if (day.proteinShare !== null && day.meals > 0 && day.proteinShare < 0.5 && hour >= 12) out.push('protein');
  else if (day.waterGoal > 0 && day.glasses < day.waterGoal / 2 && hour >= 12) out.push('water');
  out.push(hour >= 14 ? 'sweet' : 'nearby');
  if (out.length < 4) out.push(hour >= 14 ? 'nearby' : 'plan');
  return [...new Set(out)].slice(0, 4);
}

/** Avatar mood: thinking while waiting, happy briefly after something good happens. */
export type Mood = 'idle' | 'thinking' | 'happy';

/** Copyable plain text of a reply (no ** markers). */
export const plainText = (text: string) => formatReply(text).map((s) => s.text).join('');

/** Split an SSE buffer into complete JSON events; returns the unfinished rest. */
export function parseEvents(buffer: string): { events: CoachEvent[]; rest: string } {
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: CoachEvent[] = [];
  for (const block of blocks) {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('');
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as CoachEvent);
    } catch {
      // ignore a broken event
    }
  }
  return { events, rest };
}

/** Light formatting for replies: **bold** segments and "* " bullets. */
export function formatReply(text: string): { text: string; bold: boolean }[] {
  const clean = text.replace(/^[ \t]*[*-][ \t]+/gm, '• ');
  const out: { text: string; bold: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/gs;
  let last = 0;
  for (const m of clean.matchAll(re)) {
    if (m.index! > last) out.push({ text: clean.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index! + m[0].length;
  }
  if (last < clean.length) out.push({ text: clean.slice(last), bold: false });
  return out;
}
