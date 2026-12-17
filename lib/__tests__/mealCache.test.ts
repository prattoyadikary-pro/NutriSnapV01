jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearMealCache, readMealCache, writeMealCache } from '@/lib/mealCache';
import type { LoggedMeal } from '@/lib/mealRows';

const meal = { id: 'm1', items: [], mealType: 'lunch' } as unknown as LoggedMeal;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('meal cache', () => {
  beforeEach(() => AsyncStorage.clear());

  it('round-trips meals for the same user only', async () => {
    writeMealCache('user-a', [meal]);
    await flush();
    expect(await readMealCache('user-a')).toEqual([meal]);
    expect(await readMealCache('user-b')).toBeNull();
  });

  it('ignores broken or unexpected data', async () => {
    await AsyncStorage.setItem('nutrisnap.meals.cache.v1:user-a', '{not json');
    expect(await readMealCache('user-a')).toBeNull();
    await AsyncStorage.setItem('nutrisnap.meals.cache.v1:user-a', JSON.stringify([{ id: 1 }, meal]));
    expect(await readMealCache('user-a')).toEqual([meal]);
  });

  it('clears one user', async () => {
    writeMealCache('user-a', [meal]);
    await flush();
    await clearMealCache('user-a');
    expect(await readMealCache('user-a')).toBeNull();
  });
});
