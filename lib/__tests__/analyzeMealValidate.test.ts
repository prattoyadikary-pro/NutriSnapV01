// Tests the server-side validator of the analyze-meal Edge Function (pure TypeScript).
import { parseModelText, validateAnalysis } from '../../supabase/functions/analyze-meal/validate';

const item = {
  name: 'Masoor dal',
  local_name: 'Dal',
  grams: 150,
  calories: 170,
  protein_g: 10,
  carbs_g: 25,
  fat_g: 3,
  fibre_g: 6,
  confidence: 0.8,
};

describe('validateAnalysis', () => {
  it('accepts a good analysis and trims text', () => {
    const r = validateAnalysis({ items: [{ ...item, name: '  Masoor dal ' }], note: ' ' });
    expect(r).toEqual({ ok: true, value: { items: [{ ...item, name: 'Masoor dal' }], note: '' } });
  });

  it('accepts "not food" (no items, with a note)', () => {
    const r = validateAnalysis({ items: [], note: "This doesn't look like food." });
    expect(r.ok).toBe(true);
  });

  it('turns an empty or missing local name into null', () => {
    const r1 = validateAnalysis({ items: [{ ...item, local_name: '  ' }], note: '' });
    const r2 = validateAnalysis({ items: [{ ...item, local_name: null }], note: '' });
    expect(r1.ok && r1.value.items[0].local_name).toBeNull();
    expect(r2.ok && r2.value.items[0].local_name).toBeNull();
  });

  it.each([
    ['not an object', [] as unknown],
    ['missing items', { note: '' }],
    ['missing note', { items: [] }],
    ['extra top-level key', { items: [], note: '', isFood: true }],
    ['extra item key', { items: [{ ...item, portion: '1 bowl' }], note: '' }],
    ['empty name', { items: [{ ...item, name: '  ' }], note: '' }],
    ['number as string', { items: [{ ...item, calories: '170' }], note: '' }],
    ['negative grams', { items: [{ ...item, grams: -1 }], note: '' }],
    ['huge calories', { items: [{ ...item, calories: 99999 }], note: '' }],
    ['confidence above 1', { items: [{ ...item, confidence: 1.5 }], note: '' }],
    ['NaN', { items: [{ ...item, fat_g: NaN }], note: '' }],
    ['too many items', { items: Array.from({ length: 21 }, () => item), note: '' }],
    ['note too long', { items: [], note: 'x'.repeat(301) }],
  ])('rejects %s', (_label, raw) => {
    expect(validateAnalysis(raw).ok).toBe(false);
  });
});

describe('parseModelText', () => {
  it('parses plain JSON', () => {
    expect(parseModelText('{"items":[],"note":""}')).toEqual({ items: [], note: '' });
  });

  it('parses JSON inside a code fence', () => {
    expect(parseModelText('```json\n{"items":[],"note":"hi"}\n```')).toEqual({ items: [], note: 'hi' });
  });

  it('throws on non-JSON', () => {
    expect(() => parseModelText('Here is your meal: rice')).toThrow();
  });
});
