// Meal plan checks for the generate-plan Edge Function.
// Pure TypeScript (no Deno or npm imports) so it can be unit-tested with jest:
// see lib/__tests__/generatePlan.test.ts.

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export type PlanDish = {
  name: string;
  local_name: string | null;
  grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
};

export type PlanMeal = { type: MealType; name: string; dishes: PlanDish[] };
export type PlanDay = { meals: PlanMeal[] };
export type ShoppingItem = { item: string; quantity: string };
export type Plan = { days: PlanDay[]; shopping_list: ShoppingItem[]; tips: string[] };

export type Targets = { calories: number; protein_g: number; carbs_g: number; fat_g: number };
export type Totals = Targets & { fibre_g: number };

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

/** Daily totals must be within this share of each target. */
export const TOLERANCE = 0.05;
/** Small macro targets get at least this much leeway in grams. */
export const MIN_TOLERANCE_G = 4;

const NUM_LIMITS = { grams: 1500, calories: 2500, protein_g: 200, carbs_g: 400, fat_g: 200, fibre_g: 80 } as const;
const NUM_KEYS = Object.keys(NUM_LIMITS) as (keyof typeof NUM_LIMITS)[];
const MAX_TEXT = 80;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function text(v: unknown, max = MAX_TEXT): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  return t.length > 0 && t.length <= max ? t : null;
}

/** Like text(), but shortens long text (at a word break) instead of rejecting it. */
function clip(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  if (!t) return null;
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:(-]+$/, '') + '…';
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Parse the model's text reply as JSON, tolerating a ```json code fence around it. */
export function parseModelText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

export function validateDish(raw: unknown, where: string): Result<PlanDish> {
  if (!isObj(raw)) return { ok: false, reason: `${where} is not an object` };
  const name = text(raw.name);
  if (!name) return { ok: false, reason: `${where} has no valid name` };
  const local = raw.local_name == null || raw.local_name === '' ? null : text(raw.local_name);
  const dish: PlanDish = { name, local_name: local, grams: 0, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0 };
  for (const k of NUM_KEYS) {
    const v = raw[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > NUM_LIMITS[k]) {
      return { ok: false, reason: `${where} (${name}) has an invalid ${k}` };
    }
    dish[k] = round1(v);
  }
  if (dish.grams < 5) return { ok: false, reason: `${where} (${name}) has a portion under 5 g` };
  // Calories must agree with the macros (4/4/9 kcal per gram), within 20% or 30 kcal. If not, trust the
  // macros and recompute the calories (cheaper and faster than asking the model again).
  const atwater = 4 * dish.protein_g + 4 * dish.carbs_g + 9 * dish.fat_g;
  if (Math.abs(atwater - dish.calories) > Math.max(30, dish.calories * 0.2)) {
    if (atwater <= 0 || atwater > NUM_LIMITS.calories) {
      return { ok: false, reason: `${where} (${name}): calories ${dish.calories} don't match its macros (about ${Math.round(atwater)} kcal)` };
    }
    dish.calories = Math.round(atwater);
  }
  return { ok: true, value: dish };
}

export function validateMeal(raw: unknown, where: string): Result<PlanMeal> {
  if (!isObj(raw)) return { ok: false, reason: `${where} is not an object` };
  if (!MEAL_TYPES.includes(raw.type as MealType)) return { ok: false, reason: `${where} has an invalid type` };
  const name = text(raw.name) ?? MEAL_TYPES.find((t) => t === raw.type)!;
  if (!Array.isArray(raw.dishes) || raw.dishes.length < 1) {
    return { ok: false, reason: `${where} must have 1 to 6 dishes` };
  }
  const dishes: PlanDish[] = [];
  // More than 6 dishes: keep the first 6 (portions are rebalanced to the targets afterwards anyway).
  for (let i = 0; i < Math.min(raw.dishes.length, 6); i++) {
    const d = validateDish(raw.dishes[i], `${where} dish ${i + 1}`);
    if (!d.ok) return d;
    dishes.push(d.value);
  }
  return { ok: true, value: { type: raw.type as MealType, name, dishes } };
}

/** Strictly check the shape and ranges of a plan. Never trust model output. */
export function validatePlan(raw: unknown, expectedDays: number): Result<Plan> {
  if (!isObj(raw)) return { ok: false, reason: 'the answer is not an object' };
  if (!Array.isArray(raw.days) || raw.days.length < expectedDays) {
    return { ok: false, reason: `expected exactly ${expectedDays} day(s)` };
  }
  const days: PlanDay[] = [];
  // Extra days are ignored.
  for (let d = 0; d < expectedDays; d++) {
    const day = raw.days[d];
    if (!isObj(day) || !Array.isArray(day.meals) || day.meals.length < 3 || day.meals.length > 6) {
      return { ok: false, reason: `day ${d + 1} must have 3 to 6 meals` };
    }
    const meals: PlanMeal[] = [];
    for (let m = 0; m < day.meals.length; m++) {
      const meal = validateMeal(day.meals[m], `day ${d + 1} meal ${m + 1}`);
      if (!meal.ok) return meal;
      meals.push(meal.value);
    }
    days.push({ meals });
  }
  const shopping: ShoppingItem[] = [];
  if (!Array.isArray(raw.shopping_list) || raw.shopping_list.length < 1) {
    return { ok: false, reason: 'shopping_list must have 1 to 80 items' };
  }
  // A few untidy lines shouldn't sink a whole plan: long names are shortened, unusable lines skipped.
  for (const s of raw.shopping_list.slice(0, 80)) {
    const item = isObj(s) ? clip(s.item, 60) : typeof s === 'string' ? clip(s, 60) : null;
    if (!item) continue;
    shopping.push({ item, quantity: (isObj(s) && clip(s.quantity, 40)) || '' });
  }
  if (!shopping.length) return { ok: false, reason: 'a shopping_list item has no valid name' };
  const tips = Array.isArray(raw.tips) ? raw.tips.map((t) => text(t, 200)).filter((t): t is string => !!t).slice(0, 4) : [];
  return { ok: true, value: { days, shopping_list: shopping, tips } };
}

// ---------------------------------------------------------------------------
// Totals and targets
// ---------------------------------------------------------------------------
export function sumDishes(dishes: PlanDish[]): Totals {
  const t = dishes.reduce(
    (a, d) => ({
      calories: a.calories + d.calories,
      protein_g: a.protein_g + d.protein_g,
      carbs_g: a.carbs_g + d.carbs_g,
      fat_g: a.fat_g + d.fat_g,
      fibre_g: a.fibre_g + d.fibre_g,
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0 },
  );
  return {
    calories: Math.round(t.calories),
    protein_g: round1(t.protein_g),
    carbs_g: round1(t.carbs_g),
    fat_g: round1(t.fat_g),
    fibre_g: round1(t.fibre_g),
  };
}

export function dayTotals(day: PlanDay): Totals {
  return sumDishes(day.meals.flatMap((m) => m.dishes));
}

const TARGET_KEYS: (keyof Targets)[] = ['calories', 'protein_g', 'carbs_g', 'fat_g'];
const LABEL: Record<keyof Targets, string> = { calories: 'calories', protein_g: 'protein', carbs_g: 'carbs', fat_g: 'fat' };

function allowed(key: keyof Targets, target: number): number {
  return key === 'calories' ? target * TOLERANCE : Math.max(target * TOLERANCE, MIN_TOLERANCE_G);
}

/** Totals that miss their target by more than about 5%, described for the model. Empty = on target. */
export function targetProblems(totals: Totals, targets: Targets): string[] {
  const out: string[] = [];
  for (const k of TARGET_KEYS) {
    const diff = totals[k] - targets[k];
    if (Math.abs(diff) > allowed(k, targets[k])) {
      const unit = k === 'calories' ? ' kcal' : ' g';
      out.push(`${LABEL[k]} ${Math.round(totals[k])}${unit} vs target ${targets[k]}${unit} (${diff > 0 ? '+' : ''}${Math.round((diff / targets[k]) * 100)}%)`);
    }
  }
  return out;
}

export function planProblems(plan: Plan, targets: Targets): string[] {
  return plan.days.flatMap((d, i) => {
    const p = targetProblems(dayTotals(d), targets);
    return p.length ? [`day ${i + 1}: ${p.join(', ')}`] : [];
  });
}

// ---------------------------------------------------------------------------
// Rebalancing: adjust portions (not foods) so the day lands on target
// ---------------------------------------------------------------------------
export const MIN_SCALE = 0.6;
export const MAX_SCALE = 1.6;

function scaleDish(d: PlanDish, s: number): PlanDish {
  // Portions in 5 g steps (at least 5 g); nutrition follows the new weight.
  const grams = Math.max(5, Math.round((d.grams * s) / 5) * 5);
  const f = grams / d.grams;
  return {
    ...d,
    grams,
    calories: Math.round(d.calories * f),
    protein_g: round1(d.protein_g * f),
    carbs_g: round1(d.carbs_g * f),
    fat_g: round1(d.fat_g * f),
    fibre_g: round1(d.fibre_g * f),
  };
}

/**
 * Find a portion multiplier for each dish (between 0.6× and 1.6×) so the dishes' totals get as close as
 * possible to the targets: least squares on relative error, plus a small pull towards 1× so portions
 * stay natural. Projected gradient descent; a dozen dishes and four targets is tiny.
 */
export function rebalanceDishes(dishes: PlanDish[], targets: Targets): PlanDish[] {
  const n = dishes.length;
  if (n === 0) return dishes;
  const nut = dishes.map((d) => TARGET_KEYS.map((k) => d[k]));
  const tgt = TARGET_KEYS.map((k) => Math.max(1, targets[k]));
  // Calories matter most, then protein.
  const w = [3, 2, 1, 1];
  const pull = 0.02;
  const s = new Array<number>(n).fill(1);
  const clamp = (x: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, x));

  // Step size from the problem's scale keeps descent stable.
  let lip = pull;
  for (let k = 0; k < 4; k++) lip += w[k] * nut.reduce((a, row) => a + (row[k] / tgt[k]) ** 2, 0);
  const step = 0.9 / lip;

  for (let iter = 0; iter < 3000; iter++) {
    const resid = tgt.map((t, k) => (nut.reduce((a, row, i) => a + row[k] * s[i], 0) - t) / t);
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let g = pull * (s[i] - 1);
      for (let k = 0; k < 4; k++) g += (w[k] * resid[k] * nut[i][k]) / tgt[k];
      const next = clamp(s[i] - step * g);
      moved = Math.max(moved, Math.abs(next - s[i]));
      s[i] = next;
    }
    if (moved < 1e-7) break;
  }
  return dishes.map((d, i) => scaleDish(d, s[i]));
}

export function rebalanceDay(day: PlanDay, targets: Targets): PlanDay {
  const flat = day.meals.flatMap((m) => m.dishes);
  const scaled = rebalanceDishes(flat, targets);
  let i = 0;
  return { meals: day.meals.map((m) => ({ ...m, dishes: m.dishes.map(() => scaled[i++]) })) };
}

export function rebalancePlan(plan: Plan, targets: Targets): Plan {
  return { ...plan, days: plan.days.map((d) => rebalanceDay(d, targets)) };
}

// ---------------------------------------------------------------------------
// Allergies and foods to avoid
// ---------------------------------------------------------------------------
/** Words that also mean a common allergen, so "nuts" catches "cashew" and "dairy" catches "paneer". */
const ALLERGEN_WORDS: Record<string, string[]> = {
  nut: ['nut', 'almond', 'cashew', 'kaju', 'walnut', 'pistachio', 'hazelnut', 'pecan', 'badam'],
  peanut: ['peanut', 'groundnut', 'chinabadam', 'china badam'],
  dairy: ['milk', 'dudh', 'doi', 'dahi', 'curd', 'yogurt', 'yoghurt', 'cheese', 'paneer', 'ghee', 'butter', 'cream', 'lassi', 'raita', 'khoa', 'mishti doi', 'borhani'],
  milk: ['milk', 'dudh', 'doi', 'dahi', 'curd', 'yogurt', 'yoghurt', 'cheese', 'paneer', 'ghee', 'butter', 'cream', 'lassi', 'raita'],
  lactose: ['milk', 'dudh', 'doi', 'dahi', 'curd', 'yogurt', 'cheese', 'paneer', 'cream', 'lassi'],
  egg: ['egg', 'dim', 'omelette', 'omelet', 'anda'],
  fish: ['fish', 'mach', 'maach', 'ilish', 'hilsa', 'rui', 'rohu', 'pangas', 'tilapia', 'katla', 'shutki', 'tuna', 'salmon', 'sardine'],
  shellfish: ['shrimp', 'prawn', 'chingri', 'crab', 'lobster', 'kakra'],
  prawn: ['shrimp', 'prawn', 'chingri'],
  shrimp: ['shrimp', 'prawn', 'chingri'],
  gluten: ['wheat', 'atta', 'maida', 'roti', 'chapati', 'paratha', 'porota', 'naan', 'bread', 'pasta', 'noodle', 'semolina', 'suji', 'barley', 'luchi', 'puri'],
  wheat: ['wheat', 'atta', 'maida', 'roti', 'chapati', 'paratha', 'porota', 'naan', 'bread', 'pasta', 'noodle', 'suji', 'luchi', 'puri'],
  soy: ['soy', 'soya', 'tofu', 'edamame'],
  sesame: ['sesame', 'til'],
  beef: ['beef', 'goru'],
  mutton: ['mutton', 'khasi', 'goat'],
  chicken: ['chicken', 'murgi'],
  mushroom: ['mushroom'],
  brinjal: ['brinjal', 'begun', 'eggplant', 'aubergine'],
};

/** The user's allergy / avoid text, as lower-case words to look for (with common synonyms). */
export function avoidTerms(allergies: string): string[] {
  const words = allergies
    .toLowerCase()
    .split(/[,;/\n]|\band\b|\bor\b/)
    .map((t) => t.replace(/\b(allergy|allergic|to|no|avoid|intolerance|intolerant)\b/g, '').trim())
    .filter((t) => t.length >= 3);
  const out = new Set<string>();
  for (const w of words) {
    out.add(w);
    const singular = w.replace(/(es|s)$/, '');
    if (singular.length >= 3) out.add(singular);
    for (const [key, syn] of Object.entries(ALLERGEN_WORDS)) {
      if (w === key || singular === key || w.startsWith(key)) syn.forEach((s) => out.add(s));
    }
  }
  return [...out];
}

function mentions(textValue: string, term: string): boolean {
  // Whole-word match, so "dim" doesn't match "dimsum" or "nut" doesn't match "nutrition".
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${escaped}(s|es)?([^a-z]|$)`, 'i').test(textValue);
}

/** Dishes or shopping items that mention a food the user must avoid. */
export function allergyProblems(plan: Pick<Plan, 'days' | 'shopping_list'>, allergies: string): string[] {
  const terms = avoidTerms(allergies);
  if (terms.length === 0) return [];
  const hits = new Set<string>();
  plan.days.forEach((day, d) =>
    day.meals.forEach((meal) => {
      let found = false;
      for (const dish of meal.dishes) {
        const term = terms.find((t) => mentions(`${dish.name} ${dish.local_name ?? ''}`, t));
        if (term) {
          found = true;
          hits.add(`day ${d + 1} ${meal.type}: "${dish.name}" contains ${term}`);
        }
      }
      const inName = found ? undefined : terms.find((t) => mentions(meal.name, t));
      if (inName) hits.add(`day ${d + 1} ${meal.type}: meal "${meal.name}" mentions ${inName}`);
    }),
  );
  for (const s of plan.shopping_list) {
    const term = terms.find((t) => mentions(s.item, t));
    if (term) hits.add(`shopping list: "${s.item}" contains ${term}`);
  }
  return [...hits];
}

/** Everything wrong with a plan that the model should fix. Empty = good to save. */
export function reviewPlan(plan: Plan, targets: Targets, allergies: string): string[] {
  return [...allergyProblems(plan, allergies), ...planProblems(plan, targets)];
}
