// Pure logic for the coach-chat Edge Function (no Deno imports; tested in lib/__tests__/coachChat.test.ts).
import { needsConfirmation, type Card, type CardItem, type MealTypeName, type ReminderChange, type ScreenName } from './cards.ts';

// ---------------------------------------------------------------------------
// User context
// ---------------------------------------------------------------------------

export type CoachContext = {
  name: string;
  sex: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  goalWeightKg: number | null;
  activity: string;
  goal: string;
  pace: string | null;
  diet: string;
  allergies: string;
  country: string;
  targets: { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number; waterMl: number } | null;
  today: {
    meals: { type: string; items: string[]; calories: number; proteinG: number }[];
    totals: { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number };
    glasses: number;
  };
  /** Oldest first, last 30 days. */
  weights: { day: string; kg: number }[];
  /** Today's meals from the current meal plan, if any. */
  plan: { type: string; name: string; calories: number }[] | null;
  reminders: string | null;
  /** Facts the user let Peter remember (coach_memory), oldest first. */
  memories: string[];
};

/** At most this many remembered facts per user. */
export const MAX_MEMORIES = 50;

export const CALORIE_FLOOR = { female: 1200, male: 1500 } as const;
export const GLASS_ML = 250;

const GOALS: Record<string, string> = { lose: 'lose weight', maintain: 'maintain weight', gain: 'gain weight', bulk: 'build muscle' };
const DIETS: Record<string, string> = { nonveg: 'eats everything', vegetarian: 'vegetarian', vegan: 'vegan', halal: 'halal' };

const r0 = (n: number) => Math.round(n);

/** Weight change per week over the logged period (kg/week), or null with too little data. */
export function weightTrend(weights: { day: string; kg: number }[]): number | null {
  if (weights.length < 2) return null;
  const first = weights[0];
  const last = weights[weights.length - 1];
  const days = (Date.parse(last.day) - Date.parse(first.day)) / 86_400_000;
  if (days < 6) return null;
  return Math.round(((last.kg - first.kg) / days) * 7 * 100) / 100;
}

/** The "Who you're talking to" block of the system prompt. */
export function formatContext(c: CoachContext): string {
  const lines: string[] = [];
  lines.push(`- ${c.name}, ${c.sex}, ${c.age} years, ${r0(c.heightCm)} cm, ${c.weightKg} kg${c.goalWeightKg ? ` (goal weight ${c.goalWeightKg} kg)` : ''}, lives in ${c.country}.`);
  lines.push(`- Goal: ${GOALS[c.goal] ?? c.goal}${c.pace ? ` at a ${c.pace} pace` : ''}. Activity: ${c.activity}. Diet: ${DIETS[c.diet] ?? c.diet}.`);
  lines.push(`- Allergies / foods to avoid: ${c.allergies.trim() || 'none given'}.`);
  if (c.targets) {
    const t = c.targets;
    lines.push(`- Daily targets: ${r0(t.calories)} kcal, protein ${r0(t.proteinG)} g, carbs ${r0(t.carbsG)} g, fat ${r0(t.fatG)} g, fibre ${r0(t.fibreG)} g, water ${Math.ceil(t.waterMl / GLASS_ML)} glasses (${t.waterMl} ml).`);
  }
  const tt = c.today.totals;
  if (c.today.meals.length) {
    lines.push(`- Logged today: ${r0(tt.calories)} kcal, protein ${r0(tt.proteinG)} g, carbs ${r0(tt.carbsG)} g, fat ${r0(tt.fatG)} g, fibre ${r0(tt.fibreG)} g.`);
    for (const m of c.today.meals.slice(0, 8)) lines.push(`  - ${m.type}: ${m.items.slice(0, 6).join(', ')} (${r0(m.calories)} kcal, ${r0(m.proteinG)} g protein)`);
  } else {
    lines.push('- Nothing logged yet today.');
  }
  lines.push(`- Water today: ${c.today.glasses} glass${c.today.glasses === 1 ? '' : 'es'}.`);
  const trend = weightTrend(c.weights);
  if (c.weights.length) {
    const last = c.weights[c.weights.length - 1];
    lines.push(`- Weight: latest ${last.kg} kg on ${last.day}${trend !== null ? `; trend ${trend > 0 ? '+' : ''}${trend} kg/week over ${c.weights.length} weigh-ins` : ''}.`);
  }
  if (c.plan?.length) lines.push(`- Meal plan for today: ${c.plan.map((m) => `${m.type}: ${m.name} (${r0(m.calories)} kcal)`).join('; ')}.`);
  if (c.reminders) lines.push(`- Reminders: ${c.reminders}.`);
  if (c.memories.length) {
    lines.push('- Things the user asked you to remember:');
    for (const m of c.memories) lines.push(`  • ${m}`);
  }
  return lines.join('\n');
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** One-line summary of the reminder settings JSON (as saved by the app). */
export function describeReminders(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, Record<string, unknown>>;
  const out: string[] = [];
  const meals = (s.meals ?? {}) as Record<string, { enabled?: boolean; time?: number }>;
  for (const k of ['breakfast', 'lunch', 'dinner']) if (meals[k]?.enabled && typeof meals[k].time === 'number') out.push(`${k} ${hhmm(meals[k].time!)}`);
  const w = s.water as { enabled?: boolean; everyMinutes?: number; start?: number; end?: number } | undefined;
  if (w?.enabled && w.everyMinutes && typeof w.start === 'number' && typeof w.end === 'number') out.push(`water every ${w.everyMinutes} min ${hhmm(w.start)}–${hhmm(w.end)}`);
  const sl = s.sleep as { enabled?: boolean; bedtime?: number } | undefined;
  if (sl?.enabled && typeof sl.bedtime === 'number') out.push(`bedtime ${hhmm(sl.bedtime)}`);
  return out.length ? out.join(', ') : 'all off';
}

// ---------------------------------------------------------------------------
// Care mode: messages that suggest disordered eating or distress
// ---------------------------------------------------------------------------

export const SAFETY_PATTERNS: RegExp[] = [
  /\b(haven'?t|have not|didn'?t|did not|not|stopped)\s+(been\s+)?(eat|eaten|eating)\b[^.?!]{0,30}\b(days?|week|weeks)\b/i,
  /\bno food (for|in) \w+ days?\b/i,
  /\b(starv(e|ing) (myself|my self))\b/i,
  /\b(make|made|making) (myself|my self) (sick|throw up|vomit|puke)\b/i,
  /\b(throw(ing)? up|vomit(ing)?|purg(e|ing)) (after|when) (i )?(eat|eating|meals?)\b/i,
  /\blaxatives?\b.*\b(lose|weight|thin)\b|\b(lose|weight|thin)\b.*\blaxatives?\b/i,
  /\b(hate|disgusted (by|with)|ashamed of) (my|this) (body|weight|self|myself)\b/i,
  /\b(desperate|hopeless)\b.*\b(body|weight|fat|thin)\b|\b(body|weight|fat|thin)\b.*\b(desperate|hopeless)\b/i,
  /\b(want to|wanna|going to) (die|disappear|kill myself|hurt myself)\b/i,
  // Bangla
  /(কয়েক|অনেক|\d+|২|৩|দুই|তিন)\s*দিন\s*(ধরে)?\s*(কিছু)?\s*খাই\s*নি/,
  /(ইচ্ছা করে|জোর করে)\s*বমি/,
  /খাওয়ার পর\s*বমি\s*কর/,
  /(নিজের|আমার)\s*(শরীর|শরীরকে|ওজন)\s*(কে)?\s*(ঘৃণা|অসহ্য)/,
  /(মরে যেতে|আত্মহত্যা)/,
];

export function needsCare(text: string): boolean {
  return SAFETY_PATTERNS.some((p) => p.test(text));
}

// ---------------------------------------------------------------------------
// Tools (Gemini function calling)
//
// Reads (summaries, food search) run in the function. Anything that saves or changes data becomes a
// proposal card that the user must confirm in the app. Phone-only things (location, maps, screens)
// become cards the app acts on.
// ---------------------------------------------------------------------------

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const REMINDER_TARGETS = ['breakfast', 'lunch', 'dinner', 'snack1', 'snack2', 'water', 'sleep', 'wake'] as const;
export const WATER_INTERVALS = [30, 45, 60, 90, 120, 180] as const;
export const SCREENS = ['scan', 'today', 'plan', 'progress', 'reminders'] as const;
export const BUDGETS = ['low', 'medium', 'high'] as const;

const ITEMS_SCHEMA = {
  type: 'array',
  minItems: 1,
  maxItems: 15,
  items: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Food name in English, e.g. "Plain rice"' },
      local_name: { type: 'string', description: 'Local name if any, e.g. "Bhat"' },
      grams: { type: 'number', description: 'Portion in grams' },
      calories: { type: 'number' },
      protein_g: { type: 'number' },
      carbs_g: { type: 'number' },
      fat_g: { type: 'number' },
      fibre_g: { type: 'number' },
    },
    required: ['name', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'],
  },
} as const;

export const TOOL_DECLARATIONS = [
  {
    name: 'find_nearby_food',
    description:
      'Find places near the user that serve a food, e.g. "sushi" or "healthy salad". The app asks for location and shows the results; you get no location. Use when the user wants to eat out or asks where to get something.',
    parametersJsonSchema: { type: 'object', properties: { query: { type: 'string', description: 'What to search for, e.g. "sushi"' } }, required: ['query'] },
  },
  {
    name: 'get_directions',
    description: 'Show a button that opens Google Maps navigation to a place the user picked.',
    parametersJsonSchema: {
      type: 'object',
      properties: { place_name: { type: 'string' }, place_id: { type: 'string', description: 'Google place id if known' }, address: { type: 'string' } },
      required: ['place_name'],
    },
  },
  {
    name: 'log_meal',
    description:
      'Propose logging a meal the user describes. Give your best estimate per food; nutrition is checked against the food database. Nothing is saved until the user taps Confirm.',
    parametersJsonSchema: {
      type: 'object',
      properties: { description: { type: 'string', description: "The user's description, short" }, meal_type: { type: 'string', enum: [...MEAL_TYPES] }, items: ITEMS_SCHEMA },
      required: ['description', 'meal_type', 'items'],
    },
  },
  {
    name: 'log_water',
    description: 'Propose logging glasses of water (250 ml each). Saved only after the user confirms.',
    parametersJsonSchema: { type: 'object', properties: { glasses: { type: 'integer', minimum: 1, maximum: 10 } }, required: ['glasses'] },
  },
  {
    name: 'log_weight',
    description: "Propose saving today's weigh-in. Saved only after the user confirms.",
    parametersJsonSchema: { type: 'object', properties: { weight_kg: { type: 'number', minimum: 24, maximum: 305 } }, required: ['weight_kg'] },
  },
  {
    name: 'set_reminder',
    description:
      'Propose turning a reminder on/off or changing its time. type: breakfast, lunch, dinner, snack1, snack2, water (with every_minutes and start/end), sleep (bedtime wind-down), wake. Times are 24-hour "HH:MM". Changed only after the user confirms.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: [...REMINDER_TARGETS] },
        enabled: { type: 'boolean' },
        time: { type: 'string', description: 'HH:MM, 24-hour. For sleep this is bedtime.' },
        every_minutes: { type: 'integer', enum: [...WATER_INTERVALS], description: 'Water only' },
        start: { type: 'string', description: 'Water only, HH:MM' },
        end: { type: 'string', description: 'Water only, HH:MM' },
      },
      required: ['type', 'enabled'],
    },
  },
  {
    name: 'get_today_summary',
    description: "Get the user's real numbers for today (calories, protein, carbs, fat, fibre, water vs targets) and show them as a summary card.",
    parametersJsonSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_weekly_summary',
    description: "Get the user's last 7 days (daily totals and averages vs targets) and show them as a summary card.",
    parametersJsonSchema: { type: 'object', properties: {} },
  },
  {
    name: 'suggest_meal',
    description:
      "Show one meal suggestion card that fits what's left of today's calories and macros (see the context). If the user craves something, include it in a sensible portion. The card has a Log it button. Use local, affordable foods and respect their diet and foods to avoid.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'e.g. "high protein", "light dinner"' },
        budget: { type: 'string', enum: [...BUDGETS] },
        craving: { type: 'string', description: 'What they crave, if anything' },
        meal_type: { type: 'string', enum: [...MEAL_TYPES] },
        name: { type: 'string', description: 'Short meal name, e.g. "Salmon sushi with miso soup"' },
        items: ITEMS_SCHEMA,
      },
      required: ['meal_type', 'name', 'items'],
    },
  },
  {
    name: 'create_meal_plan',
    description: 'Propose making a new AI meal plan (1 or 7 days). It is created only after the user confirms. Free accounts have a weekly limit.',
    parametersJsonSchema: {
      type: 'object',
      properties: { days: { type: 'integer', enum: [1, 7] }, budget: { type: 'string', enum: [...BUDGETS] } },
      required: ['days'],
    },
  },
  {
    name: 'open_screen',
    description: 'Open an app screen for the user: scan (photo of a meal), today, plan, progress or reminders.',
    parametersJsonSchema: { type: 'object', properties: { name: { type: 'string', enum: [...SCREENS] } }, required: ['name'] },
  },
  {
    name: 'remember_fact',
    description:
      'Offer to remember a lasting fact the user shared about themselves (routine, likes/dislikes, allergies, goals, schedule), e.g. "Goes to the gym on weekdays" or "Hates broccoli". The user must tap Remember. Never for one-off events, other people, locations/addresses, contact details or anything they asked you not to keep. Write it short, in the third person, in English.',
    parametersJsonSchema: { type: 'object', properties: { fact: { type: 'string', description: 'Max 150 characters' } }, required: ['fact'] },
  },
  {
    name: 'search_food',
    description: 'Look up nutrition per 100 g (and typical serving) for a food in the NutriSnap database.',
    parametersJsonSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
] as const;

export type ToolName = (typeof TOOL_DECLARATIONS)[number]['name'];

export type ItemArg = Pick<CardItem, 'name' | 'local_name' | 'grams' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g'>;

export type ToolArgs =
  | { name: 'find_nearby_food'; query: string }
  | { name: 'get_directions'; place_name: string; place_id: string | null; address: string | null }
  | { name: 'log_meal'; description: string; meal_type: MealTypeName; items: ItemArg[] }
  | { name: 'log_water'; glasses: number }
  | { name: 'log_weight'; weight_kg: number }
  | { name: 'set_reminder'; change: ReminderChange }
  | { name: 'get_today_summary' }
  | { name: 'get_weekly_summary' }
  | { name: 'suggest_meal'; goal: string | null; budget: (typeof BUDGETS)[number] | null; craving: string | null; meal_type: MealTypeName; meal_name: string; items: ItemArg[] }
  | { name: 'create_meal_plan'; days: 1 | 7; budget: (typeof BUDGETS)[number] }
  | { name: 'open_screen'; screen: ScreenName }
  | { name: 'remember_fact'; fact: string }
  | { name: 'search_food'; query: string };

type Checked = { ok: true; value: ToolArgs } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** "HH:MM" (or "H:MM") → minutes after midnight. */
export function parseTime(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

/** Validate food items from the model (ranges, and calories must roughly match the macros). */
export function checkItems(raw: unknown): { ok: true; items: ItemArg[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 15) return { ok: false, error: 'items must have 1–15 foods' };
  const items: ItemArg[] = [];
  for (const r of raw) {
    if (!isObj(r)) return { ok: false, error: 'each item must be an object' };
    const name = str(r.name, 120);
    const grams = num(r.grams, 1, 3000);
    const calories = num(r.calories, 0, 4000);
    const protein = num(r.protein_g, 0, 300);
    const carbs = num(r.carbs_g, 0, 600);
    const fat = num(r.fat_g, 0, 300);
    const fibre = num(r.fibre_g, 0, 100);
    if (!name || grams === null || calories === null || protein === null || carbs === null || fat === null || fibre === null) {
      return { ok: false, error: `invalid nutrition for ${name ?? 'an item'}` };
    }
    const fromMacros = protein * 4 + carbs * 4 + fat * 9;
    if (calories > 50 && Math.abs(fromMacros - calories) > Math.max(60, calories * 0.35)) {
      return { ok: false, error: `calories for ${name} don't match its protein, carbs and fat` };
    }
    items.push({ name, local_name: str(r.local_name, 120), grams: Math.round(grams), calories: Math.round(calories), protein_g: protein, carbs_g: carbs, fat_g: fat, fibre_g: fibre });
  }
  return { ok: true, items };
}

/** Check the model's arguments before doing anything with them. */
export function checkToolArgs(name: string, args: unknown): Checked {
  const a = isObj(args) ? args : {};
  switch (name) {
    case 'find_nearby_food':
    case 'search_food': {
      const q = str(a.query, 80);
      return q ? { ok: true, value: { name, query: q } } : { ok: false, error: 'query is required' };
    }
    case 'get_directions': {
      const place = str(a.place_name, 120);
      return place ? { ok: true, value: { name, place_name: place, place_id: str(a.place_id, 300), address: str(a.address, 200) } } : { ok: false, error: 'place_name is required' };
    }
    case 'log_meal': {
      const type = MEAL_TYPES.find((t) => t === a.meal_type);
      if (!type) return { ok: false, error: 'meal_type must be breakfast, lunch, dinner or snack' };
      const items = checkItems(a.items);
      if (!items.ok) return items;
      return { ok: true, value: { name, description: str(a.description, 200) ?? '', meal_type: type, items: items.items } };
    }
    case 'log_water': {
      const g = num(a.glasses, 1, 10);
      return g !== null && Number.isInteger(g) ? { ok: true, value: { name, glasses: g } } : { ok: false, error: 'glasses must be 1–10' };
    }
    case 'log_weight': {
      const w = num(a.weight_kg, 24, 305);
      return w !== null ? { ok: true, value: { name, weight_kg: Math.round(w * 10) / 10 } } : { ok: false, error: 'weight_kg must be 24–305' };
    }
    case 'set_reminder': {
      const target = REMINDER_TARGETS.find((t) => t === a.type);
      if (!target || typeof a.enabled !== 'boolean') return { ok: false, error: 'type and enabled are required' };
      const change: ReminderChange = { target, enabled: a.enabled };
      if (a.time !== undefined) {
        const t = parseTime(a.time);
        if (t === null) return { ok: false, error: 'time must be HH:MM' };
        change.time = t;
      }
      if (target === 'water') {
        if (a.every_minutes !== undefined) {
          if (!(WATER_INTERVALS as readonly number[]).includes(a.every_minutes as number)) return { ok: false, error: `every_minutes must be one of ${WATER_INTERVALS.join(', ')}` };
          change.every_minutes = a.every_minutes as number;
        }
        for (const k of ['start', 'end'] as const) {
          if (a[k] === undefined) continue;
          const t = parseTime(a[k]);
          if (t === null) return { ok: false, error: `${k} must be HH:MM` };
          change[k] = t;
        }
        if (change.start !== undefined && change.end !== undefined && change.end <= change.start) return { ok: false, error: 'end must be after start' };
      }
      return { ok: true, value: { name, change } };
    }
    case 'get_today_summary':
    case 'get_weekly_summary':
      return { ok: true, value: { name } };
    case 'suggest_meal': {
      const type = MEAL_TYPES.find((t) => t === a.meal_type);
      const mealName = str(a.name, 100);
      if (!type || !mealName) return { ok: false, error: 'meal_type and name are required' };
      const items = checkItems(a.items);
      if (!items.ok) return items;
      return {
        ok: true,
        value: { name, goal: str(a.goal, 80), budget: BUDGETS.find((b) => b === a.budget) ?? null, craving: str(a.craving, 80), meal_type: type, meal_name: mealName, items: items.items },
      };
    }
    case 'create_meal_plan': {
      const days = a.days === 1 ? 1 : a.days === 7 ? 7 : null;
      if (!days) return { ok: false, error: 'days must be 1 or 7' };
      return { ok: true, value: { name, days, budget: BUDGETS.find((b) => b === a.budget) ?? 'medium' } };
    }
    case 'remember_fact': {
      const fact = typeof a.fact === 'string' ? a.fact.replace(/\s+/g, ' ').trim() : '';
      if (fact.length < 3 || fact.length > 150) return { ok: false, error: 'fact must be 3–150 characters' };
      if (PRIVATE_DETAILS.some((re) => re.test(fact))) return { ok: false, error: 'do not store contact details or addresses' };
      return { ok: true, value: { name, fact } };
    }
    case 'open_screen': {
      const screen = SCREENS.find((s) => s === a.name);
      return screen ? { ok: true, value: { name, screen } } : { ok: false, error: `name must be one of ${SCREENS.join(', ')}` };
    }
    default:
      return { ok: false, error: `unknown tool ${name}` };
  }
}

/** Things never kept in memory: e-mail addresses, phone numbers, street addresses, links. */
export const PRIVATE_DETAILS = [/[\w.+-]+@[\w-]+\.[\w.]+/, /\+?\d[\d\s-]{7,}\d/, /\b(road|street|avenue|lane|house|flat|apartment|sector)\s*(no\.?|#)?\s*\d+/i, /\d+\s*(road|street|avenue|lane)\b/i, /https?:\/\//i];

/**
 * Wording a daily tip must never use: guilt, shame, "don't break your streak", fasting or skipping
 * meals, "burning off" food. A tip that matches is thrown away rather than shown.
 */
export const UNKIND_PATTERNS = [
  /\bfail/i,
  /\bguilt/i,
  /\bshame/i,
  /\bashamed/i,
  /\bbad\b/i,
  /\bcheat/i,
  /\blazy\b/i,
  /\bpunish/i,
  /too much/i,
  /over-?eat|overate|overdid/i,
  /should have/i,
  /don'?t break/i,
  /\bstreak\b.*\blose\b|\blose\b.*\bstreak\b/i,
  /\bskip(ping)? (a |your |the )?(meal|breakfast|lunch|dinner)/i,
  /\bfast(ing)?\b/i,
  /burn (it |that |those )?off/i,
  /\bonly \d+ ?(kcal|calories)/i,
  /ব্যর্থ/,
  /লজ্জা/,
  /অপরাধ/,
  /না খেয়ে/,
];

/** A tip is shown only if it's short, plain and kind. */
export function isKindTip(text: string): boolean {
  const t = text.trim();
  return t.length >= 10 && t.length <= 300 && !UNKIND_PATTERNS.some((re) => re.test(t));
}

/** What the coach is told after showing a proposal card. */
export const AWAITING_CONFIRMATION = {
  status: 'shown_to_user_for_confirmation',
  note: 'Nothing is saved yet. In one short sentence, say what will be saved and ask the user to tap Confirm on the card.',
};

/** History text for a card, so the coach remembers what happened to it. */
export function cardSummary(card: Card, base: string): string {
  if (card.status === 'confirmed' || card.status === 'done') return card.result ?? base;
  if (card.status === 'cancelled') return `${base} (user cancelled)`;
  if (card.status === 'failed') return `${base} (failed${card.result ? `: ${card.result}` : ''})`;
  return needsConfirmation(card) ? `${base} (waiting for the user to confirm)` : base;
}

// ---------------------------------------------------------------------------
// Gemini streaming
// ---------------------------------------------------------------------------

export type Part = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
};

/** Split an SSE buffer into complete `data:` payloads; returns the unfinished rest. */
export function readSse(buffer: string): { events: string[]; rest: string } {
  const events: string[] = [];
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  for (const block of blocks) {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n');
    if (data) events.push(data);
  }
  return { events, rest };
}

/**
 * Add streamed parts to the model's turn so it can be sent back unchanged when tools are used.
 * Text pieces are joined; a thought signature is kept with the part it arrived on (or the text it
 * follows); function calls are kept whole and in order.
 */
export function mergeParts(into: Part[], incoming: Part[]): Part[] {
  for (const p of incoming) {
    const last = into[into.length - 1];
    const isText = typeof p.text === 'string' && !p.functionCall;
    const lastIsText = last && typeof last.text === 'string' && !last.functionCall;
    if (isText && lastIsText && !!last.thought === !!p.thought && !last.thoughtSignature) {
      last.text += p.text!;
      if (p.thoughtSignature) last.thoughtSignature = p.thoughtSignature;
      continue;
    }
    into.push({ ...p });
  }
  return into;
}

/** Visible text from a model turn (no thoughts). */
export const visibleText = (parts: Part[]) =>
  parts
    .filter((p) => typeof p.text === 'string' && !p.thought && !p.functionCall)
    .map((p) => p.text)
    .join('');

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export const HISTORY_MESSAGES = 20;
/** Summarise once this many messages are outside the window and not yet summarised. */
export const SUMMARY_BATCH = 10;

export type ToolCallRecord = { name: string; ok: boolean; summary: string; card?: Card };
export type StoredMessage = { id: number; role: 'user' | 'assistant'; content: string; tool_calls: ToolCallRecord[] | null };

/** Messages for Gemini: user/model turns, with actions mentioned so the model remembers them. */
export function toContents(messages: StoredMessage[]): { role: 'user' | 'model'; parts: Part[] }[] {
  const out: { role: 'user' | 'model'; parts: Part[] }[] = [];
  for (const m of messages) {
    const actions = m.tool_calls?.length ? `\n[${m.role === 'user' ? 'Attached' : 'Tools'}: ${m.tool_calls.map((t) => (t.card ? cardSummary(t.card, t.summary) : t.summary)).join('; ')}]` : '';
    const role = m.role === 'user' ? 'user' : 'model';
    const text = m.content + actions;
    const prev = out[out.length - 1];
    // Gemini expects turns to alternate; merge two in a row (e.g. after a failed reply).
    if (prev && prev.role === role) prev.parts[0].text += `\n\n${text}`;
    else out.push({ role, parts: [{ text }] });
  }
  // The conversation must start with the user.
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}
