/**
 * Hands a food picked on the Search food screen back to the scan results screen
 * ("Add a missing food"). Expo Router params are strings only, so the item travels here.
 */
import type { FoodChoice } from '@/lib/foods';
import type { MealItem } from '@/lib/meals';

type Listener = (item: MealItem) => void;
let listener: Listener | null = null;

/** Listen for a picked food. Returns a function that stops listening. */
export function onFoodPicked(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

/** Whether a screen is waiting for a pick (otherwise the Search screen logs the food itself). */
export function isPickWaiting(): boolean {
  return listener !== null;
}

export function pickFood(item: MealItem): boolean {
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
