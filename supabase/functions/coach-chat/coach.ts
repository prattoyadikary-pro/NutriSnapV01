// Pure logic for the coach-chat Edge Function (no Deno imports; tested in lib/__tests__/coachChat.test.ts).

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
};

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
// ---------------------------------------------------------------------------

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const REMINDER_TARGETS = ['breakfast', 'lunch', 'dinner', 'snack1', 'snack2', 'water', 'sleep', 'wake'] as const;
export const WATER_INTERVALS = [30, 45, 60, 90, 120, 180] as const;

export const TOOL_DECLARATIONS = [
  {
    name: 'log_water',
    description: 'Log glasses of water (250 ml each) the user drank today. Only when the user asks to log water.',
    parametersJsonSchema: {
      type: 'object',
      properties: { glasses: { type: 'integer', minimum: 1, maximum: 10, description: 'Number of glasses to add' } },
      required: ['glasses'],
    },
  },
  {
    name: 'log_meal',
    description:
      'Log a meal the user describes, with your best estimate of each food. Only when the user clearly asks to log or add a meal. Nutrition is for the portion eaten.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        meal_type: { type: 'string', enum: [...MEAL_TYPES] },
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 15,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Food name in English, e.g. "Plain rice"' },
              local_name: { type: 'string', description: 'Local name if any, e.g. "Bhat"' },
              portion: { type: 'string', description: 'e.g. "1 plate", "2 pieces"' },
              grams: { type: 'number' },
              calories: { type: 'number' },
              protein_g: { type: 'number' },
              carbs_g: { type: 'number' },
              fat_g: { type: 'number' },
              fibre_g: { type: 'number' },
            },
            required: ['name', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'],
          },
        },
      },
      required: ['meal_type', 'items'],
    },
  },
  {
    name: 'log_weight',
    description: "Save today's weigh-in. Only when the user tells you their current weight and wants it saved or tracked.",
    parametersJsonSchema: {
      type: 'object',
      properties: { weight_kg: { type: 'number', minimum: 24, maximum: 305 } },
      required: ['weight_kg'],
    },
  },
  {
    name: 'update_reminder',
    description:
      'Turn a reminder on or off or change its time. Targets: breakfast, lunch, dinner, snack1, snack2, water (with interval and start/end), sleep (bedtime wind-down), wake. Times are 24-hour "HH:MM".',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', enum: [...REMINDER_TARGETS] },
        enabled: { type: 'boolean' },
        time: { type: 'string', description: 'HH:MM, 24-hour. For sleep this is bedtime.' },
        every_minutes: { type: 'integer', enum: [...WATER_INTERVALS], description: 'Water only' },
        start: { type: 'string', description: 'Water only, HH:MM' },
        end: { type: 'string', description: 'Water only, HH:MM' },
      },
      required: ['target', 'enabled'],
    },
  },
  {
    name: 'search_food',
    description: 'Look up nutrition per 100 g (and typical serving) for a food in the NutriSnap database.',
    parametersJsonSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Food name, English or local' } },
      required: ['query'],
    },
  },
  {
    name: 'get_history',
    description: "Get the user's daily totals (calories, protein, fibre, water, meals logged) for recent days, to answer questions about trends.",
    parametersJsonSchema: {
      type: 'object',
      properties: { days: { type: 'integer', minimum: 1, maximum: 14 } },
      required: ['days'],
    },
  },
] as const;

export type ToolName = (typeof TOOL_DECLARATIONS)[number]['name'];

export type MealItemArg = {
  name: string;
  local_name: string | null;
  portion: string | null;
  grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
};

export type ToolArgs =
  | { name: 'log_water'; glasses: number }
  | { name: 'log_meal'; meal_type: (typeof MEAL_TYPES)[number]; items: MealItemArg[] }
  | { name: 'log_weight'; weight_kg: number }
  | {
      name: 'update_reminder';
      target: (typeof REMINDER_TARGETS)[number];
      enabled: boolean;
      time?: number;
      every_minutes?: number;
      start?: number;
      end?: number;
    }
  | { name: 'search_food'; query: string }
  | { name: 'get_history'; days: number };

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

/** Check the model's arguments before doing anything with them. */
export function checkToolArgs(name: string, args: unknown): Checked {
  const a = isObj(args) ? args : {};
  switch (name) {
    case 'log_water': {
      const g = num(a.glasses, 1, 10);
      return g !== null && Number.isInteger(g) ? { ok: true, value: { name, glasses: g } } : { ok: false, error: 'glasses must be 1–10' };
    }
    case 'log_meal': {
      const type = MEAL_TYPES.find((t) => t === a.meal_type);
      if (!type) return { ok: false, error: 'meal_type must be breakfast, lunch, dinner or snack' };
      if (!Array.isArray(a.items) || a.items.length < 1 || a.items.length > 15) return { ok: false, error: 'items must have 1–15 foods' };
      const items: MealItemArg[] = [];
      for (const raw of a.items) {
        if (!isObj(raw)) return { ok: false, error: 'each item must be an object' };
        const name = str(raw.name, 120);
        const grams = num(raw.grams, 1, 3000);
        const calories = num(raw.calories, 0, 4000);
        const protein = num(raw.protein_g, 0, 300);
        const carbs = num(raw.carbs_g, 0, 600);
        const fat = num(raw.fat_g, 0, 300);
        const fibre = num(raw.fibre_g, 0, 100);
        if (!name || grams === null || calories === null || protein === null || carbs === null || fat === null || fibre === null) {
          return { ok: false, error: `invalid nutrition for ${name ?? 'an item'}` };
        }
        // Energy from macros should roughly match the calories (catches made-up numbers).
        const fromMacros = protein * 4 + carbs * 4 + fat * 9;
        if (calories > 50 && Math.abs(fromMacros - calories) > Math.max(60, calories * 0.35)) {
          return { ok: false, error: `calories for ${name} don't match its protein, carbs and fat` };
        }
        items.push({ name, local_name: str(raw.local_name, 120), portion: str(raw.portion, 60), grams: Math.round(grams), calories: Math.round(calories), protein_g: protein, carbs_g: carbs, fat_g: fat, fibre_g: fibre });
      }
      return { ok: true, value: { name, meal_type: type, items } };
    }
    case 'log_weight': {
      const w = num(a.weight_kg, 24, 305);
      return w !== null ? { ok: true, value: { name, weight_kg: Math.round(w * 10) / 10 } } : { ok: false, error: 'weight_kg must be 24–305' };
    }
    case 'update_reminder': {
      const target = REMINDER_TARGETS.find((t) => t === a.target);
      if (!target || typeof a.enabled !== 'boolean') return { ok: false, error: 'target and enabled are required' };
      const value: Extract<ToolArgs, { name: 'update_reminder' }> = { name, target, enabled: a.enabled };
      if (a.time !== undefined) {
        const t = parseTime(a.time);
        if (t === null) return { ok: false, error: 'time must be HH:MM' };
        value.time = t;
      }
      if (target === 'water') {
        if (a.every_minutes !== undefined) {
          if (!(WATER_INTERVALS as readonly number[]).includes(a.every_minutes as number)) return { ok: false, error: `every_minutes must be one of ${WATER_INTERVALS.join(', ')}` };
          value.every_minutes = a.every_minutes as number;
        }
        for (const k of ['start', 'end'] as const) {
          if (a[k] === undefined) continue;
          const t = parseTime(a[k]);
          if (t === null) return { ok: false, error: `${k} must be HH:MM` };
          value[k] = t;
        }
        if (value.start !== undefined && value.end !== undefined && value.end <= value.start) return { ok: false, error: 'end must be after start' };
      }
      return { ok: true, value };
    }
    case 'search_food': {
      const q = str(a.query, 80);
      return q ? { ok: true, value: { name, query: q } } : { ok: false, error: 'query is required' };
    }
    case 'get_history': {
      const d = num(a.days, 1, 14);
      return d !== null ? { ok: true, value: { name, days: Math.round(d) } } : { ok: false, error: 'days must be 1–14' };
    }
    default:
      return { ok: false, error: `unknown tool ${name}` };
  }
}

const DAYS_ALL = [0, 1, 2, 3, 4, 5, 6];

/** Apply an update_reminder action to the app's reminder settings JSON (see lib/reminderPlan.ts). */
export function applyReminderChange(settings: unknown, change: Extract<ToolArgs, { name: 'update_reminder' }>, nowIso: string): Record<string, unknown> {
  const s: Record<string, unknown> = isObj(settings) ? structuredClone(settings) : { version: 1 };
  const obj = (k: string, d: Record<string, unknown>) => (isObj(s[k]) ? (s[k] as Record<string, unknown>) : (s[k] = d));
  switch (change.target) {
    case 'breakfast':
    case 'lunch':
    case 'dinner': {
      const meals = obj('meals', {});
      const defaults = { breakfast: 510, lunch: 810, dinner: 1230 };
      const cur = isObj(meals[change.target]) ? (meals[change.target] as Record<string, unknown>) : { time: defaults[change.target], days: DAYS_ALL };
      meals[change.target] = { ...cur, enabled: change.enabled, ...(change.time !== undefined ? { time: change.time } : {}) };
      break;
    }
    case 'snack1':
    case 'snack2': {
      const i = change.target === 'snack1' ? 0 : 1;
      const snacks = Array.isArray(s.snacks) ? [...(s.snacks as unknown[])] : [];
      while (snacks.length < 2) snacks.push({ enabled: false, time: snacks.length === 0 ? 660 : 990, days: DAYS_ALL });
      const cur = isObj(snacks[i]) ? (snacks[i] as Record<string, unknown>) : {};
      snacks[i] = { ...cur, enabled: change.enabled, ...(change.time !== undefined ? { time: change.time } : {}) };
      s.snacks = snacks;
      break;
    }
    case 'water': {
      const w = obj('water', { everyMinutes: 90, start: 540, end: 1260, days: DAYS_ALL });
      Object.assign(w, {
        enabled: change.enabled,
        ...(change.every_minutes !== undefined ? { everyMinutes: change.every_minutes } : {}),
        ...(change.start !== undefined ? { start: change.start } : {}),
        ...(change.end !== undefined ? { end: change.end } : {}),
      });
      break;
    }
    case 'sleep': {
      const sl = obj('sleep', { bedtime: 1350, windDownMinutes: 30, wakeEnabled: false, wake: 420, days: DAYS_ALL });
      Object.assign(sl, { enabled: change.enabled, ...(change.time !== undefined ? { bedtime: change.time } : {}) });
      break;
    }
    case 'wake': {
      const sl = obj('sleep', { enabled: true, bedtime: 1350, windDownMinutes: 30, wake: 420, days: DAYS_ALL });
      Object.assign(sl, { wakeEnabled: change.enabled, ...(change.enabled ? { enabled: true } : {}), ...(change.time !== undefined ? { wake: change.time } : {}) });
      break;
    }
  }
  s.updatedAt = nowIso;
  return s;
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

export type StoredMessage = { id: number; role: 'user' | 'assistant'; content: string; tool_calls: { name: string; summary: string }[] | null };

/** Messages for Gemini: user/model turns, with actions mentioned so the model remembers them. */
export function toContents(messages: StoredMessage[]): { role: 'user' | 'model'; parts: Part[] }[] {
  const out: { role: 'user' | 'model'; parts: Part[] }[] = [];
  for (const m of messages) {
    const actions = m.tool_calls?.length ? `\n[Actions taken: ${m.tool_calls.map((t) => t.summary).join('; ')}]` : '';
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
