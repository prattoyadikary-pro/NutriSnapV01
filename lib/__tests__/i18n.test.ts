jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
import { bn } from '@/lib/i18n/bn';
import { en } from '@/lib/i18n/en';
import { format } from '@/lib/i18n';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  it('Bangla has every key, with the same placeholders', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(bn[key]).toBeTruthy();
      expect([key, placeholders(bn[key])]).toEqual([key, placeholders(en[key])]);
    }
  });
  it('fills placeholders', () => {
    expect(format('Hi, {name}', { name: 'Rina' })).toBe('Hi, Rina');
    expect(format('{a} {b}', { a: 1 })).toBe('1 {b}');
  });
});
