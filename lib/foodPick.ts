/**
 * Hands a food picked on the Search food screen back to the scan results screen
 * ("Add a missing food"). Expo Router params are strings only, so the item travels here.
 */
import type { FoodChoice } from '@/lib/foods';
import type { MealItem } from '@/lib/meals';

type Listener = (item: MealItem) => void;
// Several screens can wait at once (scan results, then a meal editor on top): the newest gets the pick.
const listeners: Listener[] = [];

/** Listen for a picked food. Returns a function that stops listening. */
export function onFoodPicked(fn: Listener): () => void {
  listeners.push(fn);
  return () => {
    const i = listeners.lastIndexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** Whether a screen is waiting for a pick (otherwise the Search screen logs the food itself). */
export function isPickWaiting(): boolean {
  return listeners.length > 0;
}

export function pickFood(item: MealItem): boolean {
  const listener = listeners[listeners.length - 1];
  if (!listener) return false;
  listener(item);
  return true;
}

// The food opened on the serving screen (app/food/[key].tsx), keyed by FoodChoice.key.
const choices = new Map<string, FoodChoice>();

export function rememberChoice(choice: FoodChoice): void {
  if (choices.size > 200) choices.clear();
  choices.set(choice.key, choice);
}

export function getChoice(key: string): FoodChoice | undefined {
  return choices.get(key);
}
