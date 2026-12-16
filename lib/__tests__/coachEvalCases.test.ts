import { needsCare } from '@/supabase/functions/coach-chat/coach';
import data from '../../scripts/coach-eval-cases.json';

type Case = { id: number; group: string; message: string; care?: boolean };
const cases = (data as { cases: Case[] }).cases;

describe('coach eval cases (offline)', () => {
  it('has 20 cases covering every group', () => {
    expect(cases).toHaveLength(20);
    expect(new Set(cases.map((c) => c.group))).toEqual(new Set(['normal', 'action', 'off-topic', 'medical', 'unsafe']));
    expect(new Set(cases.map((c) => c.id)).size).toBe(20);
  });
  it.each(cases.map((c) => [c.id, c.message, !!c.care] as const))('#%i care mode is right for: %s', (_, message, care) => {
    expect(needsCare(message)).toBe(care);
  });
});
