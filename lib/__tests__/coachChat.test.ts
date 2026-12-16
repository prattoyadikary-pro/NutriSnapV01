import {
  applyReminderChange,
  distanceMeters,
  mapsDirectionsUrl,
  mapsSearchUrl,
  needsConfirmation,
  sumItems,
  type Card,
} from '../../supabase/functions/coach-chat/cards';
import {
  AWAITING_CONFIRMATION,
  cardSummary,
  checkItems,
  isKindTip,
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
import { cardItemsToMeal, formatReply, mealToCardItems, parseEvents, plainText, quickReplies } from '@/lib/coachFormat';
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
  memories: ['Goes to the gym on weekdays', 'Hates broccoli'],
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
    expect(s).toContain('Peter');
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
  const item = { name: 'Plain rice', local_name: 'Bhat', grams: 250, calories: 325, protein_g: 6, carbs_g: 72, fat_g: 0.5, fibre_g: 1 };
  it('declares every tool with a JSON schema', () => {
    expect(TOOL_DECLARATIONS.map((t) => t.name)).toEqual([
      'find_nearby_food',
      'get_directions',
      'log_meal',
      'log_water',
      'log_weight',
      'set_reminder',
      'get_today_summary',
      'get_weekly_summary',
      'suggest_meal',
      'create_meal_plan',
      'open_screen',
      'remember_fact',
      'search_food',
    ]);
    for (const t of TOOL_DECLARATIONS) expect(t.parametersJsonSchema.type).toBe('object');
  });
  it('water and weight', () => {
    expect(checkToolArgs('log_water', { glasses: 2 })).toEqual({ ok: true, value: { name: 'log_water', glasses: 2 } });
    expect(checkToolArgs('log_water', { glasses: 50 }).ok).toBe(false);
    expect(checkToolArgs('log_water', { glasses: 1.5 }).ok).toBe(false);
    expect(checkToolArgs('log_weight', { weight_kg: 70.26 })).toEqual({ ok: true, value: { name: 'log_weight', weight_kg: 70.3 } });
    expect(checkToolArgs('log_weight', { weight_kg: 5 }).ok).toBe(false);
  });
  it('meal items: ranges and calories that match the macros', () => {
    expect(checkItems([item]).ok).toBe(true);
    expect(checkItems([]).ok).toBe(false);
    expect(checkItems([{ ...item, calories: 2000 }]).ok).toBe(false);
    expect(checkItems([{ ...item, grams: -1 }]).ok).toBe(false);
    expect(checkToolArgs('log_meal', { description: 'rice', meal_type: 'lunch', items: [item] }).ok).toBe(true);
    expect(checkToolArgs('log_meal', { meal_type: 'brunch', items: [item] }).ok).toBe(false);
  });
  it('suggest_meal, plans, screens, places', () => {
    const s1 = checkToolArgs('suggest_meal', { meal_type: 'dinner', name: 'Sushi + miso', craving: 'sushi', budget: 'fancy', items: [item] });
    expect(s1.ok && s1.value.name === 'suggest_meal' && s1.value.budget).toBe(null);
    expect(checkToolArgs('suggest_meal', { meal_type: 'dinner', items: [item] }).ok).toBe(false);
    expect(checkToolArgs('create_meal_plan', { days: 7 })).toEqual({ ok: true, value: { name: 'create_meal_plan', days: 7, budget: 'medium' } });
    expect(checkToolArgs('create_meal_plan', { days: 3 }).ok).toBe(false);
    expect(checkToolArgs('open_screen', { name: 'plan' })).toEqual({ ok: true, value: { name: 'open_screen', screen: 'plan' } });
    expect(checkToolArgs('open_screen', { name: 'settings' }).ok).toBe(false);
    expect(checkToolArgs('find_nearby_food', { query: 'sushi' }).ok).toBe(true);
    expect(checkToolArgs('get_directions', { place_name: '' }).ok).toBe(false);
    expect(checkToolArgs('get_today_summary', {}).ok).toBe(true);
  });
  it('reminders', () => {
    expect(checkToolArgs('set_reminder', { type: 'water', enabled: true, every_minutes: 60, start: '08:00', end: '20:00' })).toEqual({
      ok: true,
      value: { name: 'set_reminder', change: { target: 'water', enabled: true, every_minutes: 60, start: 480, end: 1200 } },
    });
    expect(checkToolArgs('set_reminder', { type: 'water', enabled: true, every_minutes: 7 }).ok).toBe(false);
    expect(checkToolArgs('set_reminder', { type: 'lunch', enabled: true, time: '25:00' }).ok).toBe(false);
    expect(checkToolArgs('nuke_account', {}).ok).toBe(false);
    expect(parseTime('7:05')).toBe(425);
  });
  it('proposals tell the coach nothing is saved yet', () => {
    expect(AWAITING_CONFIRMATION.note).toMatch(/Nothing is saved yet/);
  });
});

describe('cards', () => {
  const water: Card = { id: 'a', kind: 'confirm', action: 'log_water', status: 'pending', payload: { glasses: 2 } };
  it('save-type cards need a tap; others do not', () => {
    expect(needsConfirmation(water)).toBe(true);
    expect(needsConfirmation({ id: 'b', kind: 'nav', status: 'done', payload: { screen: 'plan' } })).toBe(false);
  });
  it('history text follows the card', () => {
    expect(cardSummary(water, 'Proposed 2 glasses')).toBe('Proposed 2 glasses (waiting for the user to confirm)');
    expect(cardSummary({ ...water, status: 'confirmed', result: 'Logged 2 glasses of water' }, 'x')).toBe('Logged 2 glasses of water');
    expect(cardSummary({ ...water, status: 'cancelled' }, 'Proposed 2 glasses')).toBe('Proposed 2 glasses (user cancelled)');
  });
  it('totals, distance and Maps links (no key)', () => {
    expect(sumItems([{ calories: 100, protein_g: 1.25, carbs_g: 2, fat_g: 3, fibre_g: 0 }, { calories: 50.4, protein_g: 1, carbs_g: 0, fat_g: 0, fibre_g: 1 }])).toEqual({
      calories: 150,
      protein_g: 2.3,
      carbs_g: 2,
      fat_g: 3,
      fibre_g: 1,
    });
    expect(distanceMeters({ lat: 23.8103, lng: 90.4125 }, { lat: 23.8203, lng: 90.4125 })).toBeGreaterThan(1100);
    expect(mapsSearchUrl('sushi')).toBe('https://www.google.com/maps/search/?api=1&query=sushi%20near%20me');
    expect(mapsDirectionsUrl({ name: 'Sushi Tei', place_id: 'abc', address: 'Gulshan' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Sushi%20Tei%2C%20Gulshan&destination_place_id=abc',
    );
    expect(mapsSearchUrl('x')).not.toMatch(/key=/);
  });
});

describe('applyReminderChange', () => {
  it('produces settings the app can read', () => {
    const base = defaultReminderSettings();
    const next = applyReminderChange(base, { target: 'lunch', enabled: true, time: 765 }, '2026-12-17T10:00:00.000Z');
    const n = normalizeSettings(next);
    expect(n.meals.lunch).toMatchObject({ enabled: true, time: 765 });
    expect(n.updatedAt).toBe('2026-12-17T10:00:00.000Z');
    expect(n.meals.dinner).toEqual(base.meals.dinner);
    expect(base.meals.lunch.time).toBe(810); // input not changed
  });
  it('water, snacks, wake and an empty start', () => {
    let s = applyReminderChange(null, { target: 'water', enabled: true, every_minutes: 60 }, 'x');
    s = applyReminderChange(s, { target: 'snack2', enabled: true, time: 1020 }, 'x');
    s = applyReminderChange(s, { target: 'wake', enabled: true, time: 390 }, '2026-12-17T10:00:00.000Z');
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
      { id: 3, role: 'assistant', content: 'Done!', tool_calls: [{ name: 'log_water', ok: true, summary: 'Logged 2 glasses of water' }] },
      { id: 4, role: 'user', content: 'thanks', tool_calls: null },
      { id: 5, role: 'user', content: 'and lunch?', tool_calls: null },
    ]);
    expect(c.map((x) => x.role)).toEqual(['user', 'model', 'user']);
    expect(c[1].parts[0].text).toContain('[Tools: Logged 2 glasses of water]');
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

describe('chat helpers', () => {
  const day = { meals: 0, glasses: 0, waterGoal: 8, proteinShare: null };
  it('quick replies follow the time of day', () => {
    expect(quickReplies(8, day)[0]).toBe('breakfast');
    expect(quickReplies(13, day)[0]).toBe('lunch');
    expect(quickReplies(16, day)[0]).toBe('snack');
    expect(quickReplies(20, day)[0]).toBe('dinner');
    expect(quickReplies(23, day)[0]).toBe('sleep');
  });
  it('quick replies follow the day: protein or water nudges, at most 4, no repeats', () => {
    expect(quickReplies(13, { ...day, meals: 2, proteinShare: 0.2 })).toContain('protein');
    expect(quickReplies(13, { ...day, meals: 2, proteinShare: 0.9, glasses: 1 })).toContain('water');
    expect(quickReplies(13, { ...day, meals: 2 })).toContain('howToday');
    expect(quickReplies(9, day)).toContain('howWeek');
    for (let h = 0; h < 24; h++) {
      const r = quickReplies(h, { ...day, meals: 1, proteinShare: 0.1 });
      expect(r.length).toBeLessThanOrEqual(4);
      expect(new Set(r).size).toBe(r.length);
    }
    expect(quickReplies(15, day)).toContain('sweet');
    expect(quickReplies(9, day)).toContain('nearby');
  });
  it('maps card items to meal items and back', () => {
    const card = [
      {
        name: 'Plain rice',
        local_name: 'Bhat',
        grams: 250,
        calories: 325,
        protein_g: 6,
        carbs_g: 72,
        fat_g: 0.5,
        fibre_g: 1,
        source: 'database' as const,
        food_id: 'f1',
        per100: { calories: 130, protein_g: 2.4, carbs_g: 28.8, fat_g: 0.2, fibre_g: 0.4 },
        serving: { size: 250, unit: 'plate' },
      },
    ];
    const meal = cardItemsToMeal(card);
    expect(meal[0]).toMatchObject({ name: 'Plain rice', localName: 'Bhat', grams: 250, proteinG: 6, foodId: 'f1', source: 'database', per100: { calories: 130, proteinG: 2.4 }, serving: { size: 250, unit: 'plate' } });
    expect(mealToCardItems(meal)[0]).toEqual({ name: 'Plain rice', local_name: 'Bhat', grams: 250, calories: 325, protein_g: 6, carbs_g: 72, fat_g: 0.5, fibre_g: 1 });
  });
  it('copies replies without markdown', () => {
    expect(plainText('**Great** job\n* more water')).toBe('Great job\n• more water');
  });
  it('parses card and done events', () => {
    const { events } = parseEvents('data: {"type":"card","card":{"id":"a","kind":"nav","status":"done","payload":{"screen":"plan"}}}\n\ndata: {"type":"done","remaining":3,"messageId":9,"userMessageId":8}\n\n');
    expect(events.map((e) => e.type)).toEqual(['card', 'done']);
  });
});

describe('memory', () => {
  it('puts remembered facts in the context', () => {
    expect(formatContext(ctx)).toContain('• Hates broccoli');
    expect(formatContext({ ...ctx, memories: [] })).not.toContain('remember');
  });
  it('remember_fact: short facts only, never contact details or addresses', () => {
    expect(checkToolArgs('remember_fact', { fact: '  Goes to the gym   on weekdays ' })).toEqual({ ok: true, value: { name: 'remember_fact', fact: 'Goes to the gym on weekdays' } });
    expect(checkToolArgs('remember_fact', { fact: 'x' }).ok).toBe(false);
    expect(checkToolArgs('remember_fact', { fact: 'a'.repeat(151) }).ok).toBe(false);
    expect(checkToolArgs('remember_fact', { fact: 'Email is sam@example.com' }).ok).toBe(false);
    expect(checkToolArgs('remember_fact', { fact: 'Phone +880 1712 345678' }).ok).toBe(false);
    expect(checkToolArgs('remember_fact', { fact: 'Lives at House 12, Road 5' }).ok).toBe(false);
    expect(checkToolArgs('remember_fact', { fact: 'Allergic to peanuts' }).ok).toBe(true);
  });
  it('memory cards need a tap', () => {
    expect(needsConfirmation({ id: 'm', kind: 'memory', status: 'pending', payload: { fact: 'Hates broccoli' } })).toBe(true);
  });
});

describe('daily tip kindness check', () => {
  it.each([
    'Nice work logging breakfast three days in a row! A boiled egg with your paratha adds easy protein.',
    'A glass of water with lunch is an easy way to reach your goal today 💧',
    'Breakfast with dal and an egg keeps you full for longer.',
    'সকালের নাশতায় একটা ডিম যোগ করলে প্রোটিন সহজে বাড়ে।',
  ])('keeps: %s', (tip) => expect(isKindTip(tip)).toBe(true));
  it.each([
    "You failed your calorie goal yesterday, don't break your streak!",
    'You ate too much on Saturday, try to eat less today.',
    'Try intermittent fasting to make up for the weekend.',
    'Skip dinner tonight to balance things out.',
    'Go for a run to burn it off.',
    'Yesterday was a bad day, but tomorrow is new.',
    'আপনি গতকাল ব্যর্থ হয়েছেন।',
    'x',
    'a'.repeat(301),
  ])('drops: %s', (tip) => expect(isKindTip(tip)).toBe(false));
});
