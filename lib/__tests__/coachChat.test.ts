import {
  applyReminderChange,
  checkToolArgs,
  describeReminders,
  formatContext,
  mergeParts,
  needsCare,
  parseTime,
  readSse,
  toContents,
  TOOL_DECLARATIONS,
  visibleText,
  weightTrend,
  type CoachContext,
  type Part,
} from '../../supabase/functions/coach-chat/coach';
import { CARE_MODE_NOTE, COACH_PROMPT, fill, LIMIT_MESSAGES } from '../../supabase/functions/coach-chat/prompt';
import { formatReply, parseEvents } from '@/lib/coachFormat';
import { defaultReminderSettings, normalizeSettings } from '@/lib/reminderPlan';

const ctx: CoachContext = {
  name: 'Rafi',
  sex: 'male',
  age: 28,
  heightCm: 172,
  weightKg: 74,
  goalWeightKg: 70,
  activity: 'light',
  goal: 'lose',
  pace: 'moderate',
  diet: 'halal',
  allergies: 'peanuts',
  country: 'Bangladesh',
  targets: { calories: 2100, proteinG: 120, carbsG: 250, fatG: 65, fibreG: 30, waterMl: 2500 },
  today: { meals: [{ type: 'breakfast', items: ['Roti', 'Egg'], calories: 420, proteinG: 18 }], totals: { calories: 420, proteinG: 18, carbsG: 50, fatG: 15, fibreG: 4 }, glasses: 3 },
  weights: [
    { day: '2026-12-01', kg: 75 },
    { day: '2026-12-15', kg: 74 },
  ],
  plan: [{ type: 'lunch', name: 'Rice + fish curry', calories: 650 }],
  reminders: 'lunch 13:30',
};

describe('context', () => {
  it('includes the real numbers the coach should use', () => {
    const text = formatContext(ctx);
    for (const s of ['Rafi', '2100 kcal', 'protein 120 g', '10 glasses', 'peanuts', 'Roti, Egg', 'Water today: 3 glasses', '-0.5 kg/week', 'Rice + fish curry', 'lunch 13:30', 'goal weight 70 kg']) {
      expect(text).toContain(s);
    }
  });
  it('weight trend needs at least a week', () => {
    expect(weightTrend([{ day: '2026-12-10', kg: 70 }, { day: '2026-12-12', kg: 69 }])).toBeNull();
    expect(weightTrend(ctx.weights)).toBe(-0.5);
  });
  it('fills the system prompt with no leftover placeholders', () => {
    const s = fill(COACH_PROMPT, { context: 'x', language: 'English', calorie_floor: 1500, calorie_target: 2100, today: '2026-12-17', weekday: 'Thursday', time: '10:00' });
    expect(s).not.toMatch(/\{\{\w+\}\}/);
    expect(s).toContain('Never recommend eating below 1500 kcal');
    expect(s).toContain('Nuri');
  });
  it('limit message is friendly in both languages', () => {
    expect(fill(LIMIT_MESSAGES.en, { limit: 20 })).toContain('20 messages');
    expect(fill(LIMIT_MESSAGES.bn, { limit: 20 })).toContain('20টি');
  });
  it('describes the app reminder settings', () => {
    expect(describeReminders(defaultReminderSettings())).toBe('breakfast 08:30, lunch 13:30, dinner 20:30, water every 90 min 09:00–21:00');
    expect(describeReminders(null)).toBeNull();
  });
});

describe('care mode', () => {
  it.each([
    "I haven't eaten in 3 days",
    'I have not been eating for days',
    'I make myself sick after dinner',
    'I throw up after eating',
    'I feel so desperate about my weight',
    'I hate my body',
    'taking laxatives to lose weight',
    'আমি ৩ দিন ধরে কিছু খাইনি',
    'খাওয়ার পর বমি করি',
  ])('detects "%s"', (msg) => expect(needsCare(msg)).toBe(true));

  it.each(['How much protein in 2 eggs?', 'I ate too much rice today', 'Should I eat before the gym?', 'I feel sick, should I eat soup?', 'লাঞ্চে কী খাব?'])(
    'does not trigger on "%s"',
    (msg) => expect(needsCare(msg)).toBe(false),
  );

  it('care note forbids numbers and actions', () => {
    expect(CARE_MODE_NOTE).toMatch(/Do not mention calories/);
    expect(CARE_MODE_NOTE).toMatch(/Do not take any actions/);
  });
});

describe('tool arguments', () => {
  it('declares every tool with a JSON schema', () => {
    expect(TOOL_DECLARATIONS.map((t) => t.name)).toEqual(['log_water', 'log_meal', 'log_weight', 'update_reminder', 'search_food', 'get_history']);
  });
  it('water', () => {
    expect(checkToolArgs('log_water', { glasses: 2 })).toEqual({ ok: true, value: { name: 'log_water', glasses: 2 } });
    expect(checkToolArgs('log_water', { glasses: 50 }).ok).toBe(false);
    expect(checkToolArgs('log_water', { glasses: 1.5 }).ok).toBe(false);
  });
  it('meals: checks ranges and that calories match macros', () => {
    const item = { name: 'Plain rice', local_name: 'Bhat', grams: 250, calories: 325, protein_g: 6, carbs_g: 72, fat_g: 0.5, fibre_g: 1 };
    const ok = checkToolArgs('log_meal', { meal_type: 'lunch', items: [item] });
    expect(ok.ok).toBe(true);
    expect(checkToolArgs('log_meal', { meal_type: 'brunch', items: [item] }).ok).toBe(false);
    expect(checkToolArgs('log_meal', { meal_type: 'lunch', items: [] }).ok).toBe(false);
    expect(checkToolArgs('log_meal', { meal_type: 'lunch', items: [{ ...item, calories: 2000 }] }).ok).toBe(false);
    expect(checkToolArgs('log_meal', { meal_type: 'lunch', items: [{ ...item, grams: -1 }] }).ok).toBe(false);
  });
  it('weight and reminders', () => {
    expect(checkToolArgs('log_weight', { weight_kg: 70.26 })).toEqual({ ok: true, value: { name: 'log_weight', weight_kg: 70.3 } });
    expect(checkToolArgs('log_weight', { weight_kg: 5 }).ok).toBe(false);
    expect(checkToolArgs('update_reminder', { target: 'water', enabled: true, every_minutes: 60, start: '08:00', end: '20:00' })).toEqual({
      ok: true,
      value: { name: 'update_reminder', target: 'water', enabled: true, every_minutes: 60, start: 480, end: 1200 },
    });
    expect(checkToolArgs('update_reminder', { target: 'water', enabled: true, every_minutes: 7 }).ok).toBe(false);
    expect(checkToolArgs('update_reminder', { target: 'lunch', enabled: true, time: '25:00' }).ok).toBe(false);
    expect(checkToolArgs('nuke_account', {}).ok).toBe(false);
    expect(parseTime('7:05')).toBe(425);
  });
});

describe('applyReminderChange', () => {
  const change = (args: Record<string, unknown>) => {
    const c = checkToolArgs('update_reminder', args);
    if (!c.ok || c.value.name !== 'update_reminder') throw new Error('bad');
    return c.value;
  };
  it('produces settings the app can read', () => {
    const base = defaultReminderSettings();
    const next = applyReminderChange(base, change({ target: 'lunch', enabled: true, time: '12:45' }), '2026-12-17T10:00:00.000Z');
    const n = normalizeSettings(next);
    expect(n.meals.lunch).toMatchObject({ enabled: true, time: 765 });
    expect(n.updatedAt).toBe('2026-12-17T10:00:00.000Z');
    expect(n.meals.dinner).toEqual(base.meals.dinner);
    expect(base.meals.lunch.time).toBe(810); // input not changed
  });
  it('water, snacks, wake and an empty start', () => {
    let s = applyReminderChange(null, change({ target: 'water', enabled: true, every_minutes: 60 }), 'x');
    s = applyReminderChange(s, change({ target: 'snack2', enabled: true, time: '17:00' }), 'x');
    s = applyReminderChange(s, change({ target: 'wake', enabled: true, time: '06:30' }), '2026-12-17T10:00:00.000Z');
    const n = normalizeSettings(s);
    expect(n.water).toMatchObject({ enabled: true, everyMinutes: 60 });
    expect(n.snacks[1]).toMatchObject({ enabled: true, time: 1020 });
    expect(n.sleep).toMatchObject({ enabled: true, wakeEnabled: true, wake: 390 });
  });
});

describe('streaming', () => {
  it('reads SSE events across chunk boundaries', () => {
    const a = readSse('data: {"a":1}\n\ndata: {"b"');
    expect(a.events).toEqual(['{"a":1}']);
    const b = readSse(`${a.rest}:2}\r\n\r\n`);
    expect(b.events).toEqual(['{"b":2}']);
    expect(b.rest).toBe('');
  });
  it('merges text and keeps function calls and signatures', () => {
    const parts: Part[] = [];
    mergeParts(parts, [{ text: 'Sure, ' }]);
    mergeParts(parts, [{ text: 'logging it.' }]);
    mergeParts(parts, [{ functionCall: { name: 'log_water', args: { glasses: 1 } }, thoughtSignature: 'sig1' }]);
    mergeParts(parts, [{ text: '', thoughtSignature: 'sig2' }]);
    expect(parts).toEqual([
      { text: 'Sure, logging it.' },
      { functionCall: { name: 'log_water', args: { glasses: 1 } }, thoughtSignature: 'sig1' },
      { text: '', thoughtSignature: 'sig2' },
    ]);
    expect(visibleText(parts)).toBe('Sure, logging it.');
  });
  it('a signature on trailing empty text attaches to the text before it', () => {
    const parts = mergeParts([], [{ text: 'Hi' }, { text: '', thoughtSignature: 's' }]);
    expect(parts).toEqual([{ text: 'Hi', thoughtSignature: 's' }]);
  });
});

describe('history', () => {
  it('alternates turns, starts with the user and mentions actions', () => {
    const c = toContents([
      { id: 1, role: 'assistant', content: 'orphan', tool_calls: null },
      { id: 2, role: 'user', content: 'log 2 glasses', tool_calls: null },
      { id: 3, role: 'assistant', content: 'Done!', tool_calls: [{ name: 'log_water', summary: 'Logged 2 glasses of water' }] },
      { id: 4, role: 'user', content: 'thanks', tool_calls: null },
      { id: 5, role: 'user', content: 'and lunch?', tool_calls: null },
    ]);
    expect(c.map((x) => x.role)).toEqual(['user', 'model', 'user']);
    expect(c[1].parts[0].text).toContain('[Actions taken: Logged 2 glasses of water]');
    expect(c[2].parts[0].text).toBe('thanks\n\nand lunch?');
  });
});

describe('app client helpers', () => {
  it('parses streamed events', () => {
    const a = parseEvents('data: {"type":"text","text":"Hi"}\n\ndata: {"type":"te');
    expect(a.events).toEqual([{ type: 'text', text: 'Hi' }]);
    expect(parseEvents(`${a.rest}xt","text":" there"}\n\n`).events).toEqual([{ type: 'text', text: ' there' }]);
  });
  it('formats bold and bullets', () => {
    expect(formatReply('Try **dal**:\n* eggs\n- fish')).toEqual([
      { text: 'Try ', bold: false },
      { text: 'dal', bold: true },
      { text: ':\n• eggs\n• fish', bold: false },
    ]);
  });
});
