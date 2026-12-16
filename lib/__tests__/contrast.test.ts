// Every text colour must stay readable (WCAG AA): 4.5:1 for text, 3:1 for icons and chart fills.
import { Colors, type ThemeColors } from '@/constants/theme';

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TEXT: (keyof ThemeColors)[] = ['text', 'textMuted', 'textSubtle', 'primary', 'success', 'warning', 'danger', 'accentText'];
const GRAPHIC: (keyof ThemeColors)[] = ['protein', 'carbs', 'fat', 'fibre', 'water', 'tabIconDefault', 'primary'];
const BACKGROUNDS: (keyof ThemeColors)[] = ['background', 'surface', 'surfaceMuted', 'primarySoft'];

describe.each(Object.entries(Colors))('%s theme', (_name, t) => {
  it.each(TEXT)('%s text is readable', (fg) => {
    for (const bg of BACKGROUNDS) expect([bg, Math.round(ratio(t[fg], t[bg]) * 100) / 100]).toEqual([bg, expect.any(Number)]);
    for (const bg of BACKGROUNDS) expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(GRAPHIC)('%s graphics are visible', (fg) => {
    for (const bg of ['surface', 'surfaceMuted'] as const) expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(3);
  });
  it('button text on primary is readable', () => {
    expect(ratio(t.onPrimary, t.primary)).toBeGreaterThanOrEqual(4.5);
  });
});
