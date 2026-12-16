// Prompts and JSON schemas for the generate-plan Edge Function (pure, no Deno imports).
import type { PlanMeal, Targets } from './plan.ts';

export type Budget = 'low' | 'medium' | 'high';

export type PlanContext = {
  days: 1 | 7;
  budget: Budget;
  targets: Targets & { fibre_g: number };
  goal: string;
  countryName: string;
  countryCode: string;
  diet: string;
  allergies: string;
};

const DIETS: Record<string, string> = {
  nonveg: 'eats everything (meat, fish, eggs, dairy)',
  vegetarian: 'vegetarian: no meat, fish or seafood; eggs and dairy are fine',
  vegan: 'vegan: no meat, fish, seafood, eggs, dairy, ghee or honey',
  halal: 'halal: no pork or alcohol; meat must be halal',
};

const GOALS: Record<string, string> = {
  lose: 'lose weight (keep protein high and meals filling)',
  maintain: 'maintain weight',
  gain: 'gain weight steadily',
  bulk: 'build muscle (protein spread across meals)',
};

const BUDGETS: Record<Budget, string> = {
  low: 'LOW budget: the cheapest everyday staples, seasonal vegetables, lentils, eggs and small or cheap fish; meat at most a few times a week; no imported or specialty items',
  medium: 'MEDIUM budget: ordinary home cooking with chicken or fish most days and some fruit',
  high: 'HIGH budget: more variety allowed (more fish and meat, nuts, fruit, yogurt), still mostly local foods',
};

/** Local, affordable foods to prefer, by country. */
const LOCAL_FOODS: Record<string, string> = {
  BD: 'rice (bhat), atta roti, ruti, khichuri, masoor/mung/chola dal, rui, tilapia, pangas, ilish (when affordable), small fish (mola, kachki), eggs, chicken, seasonal vegetables (lau, potol, begun, shak, cauliflower, pumpkin), bhorta, bhaji, doi, chira, muri, bananas, guava, seasonal fruit, tea',
  IN: 'rice, roti, dal, rajma, chana, paneer, curd, eggs, chicken, fish, seasonal sabzi, poha, upma, idli, dosa, fruit',
  PK: 'roti, rice, daal, chana, eggs, chicken, beef or mutton (halal), dahi, seasonal sabzi, fruit',
};

export const MEDICAL_NOTE =
  'This plan is general guidance, not medical advice. If you have a medical condition (such as diabetes, kidney disease or high blood pressure), are pregnant or take medication, check with your doctor or a dietitian before changing your diet.';

const DISH_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Dish name in English, e.g. "Masoor dal"' },
    local_name: { type: ['string', 'null'], description: 'Local name if different, e.g. "Musur dal", else null' },
    grams: { type: 'number', description: 'Cooked portion in grams' },
    calories: { type: 'number' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
    fibre_g: { type: 'number' },
  },
  required: ['name', 'local_name', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'],
};

const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    name: { type: 'string', description: 'Short meal title, e.g. "Rice, dal and rui curry"' },
    dishes: { type: 'array', items: DISH_SCHEMA },
  },
  required: ['type', 'name', 'dishes'],
};

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    days: {
      type: 'array',
      items: { type: 'object', properties: { meals: { type: 'array', items: MEAL_SCHEMA } }, required: ['meals'] },
    },
    shopping_list: {
      type: 'array',
      items: {
        type: 'object',
        properties: { item: { type: 'string' }, quantity: { type: 'string', description: 'Total to buy, e.g. "1.5 kg"' } },
        required: ['item', 'quantity'],
      },
    },
    tips: { type: 'array', items: { type: 'string' }, description: '2 or 3 short, practical cooking or budget tips' },
  },
  required: ['days', 'shopping_list', 'tips'],
};

export const SWAP_SCHEMA = {
  type: 'object',
  properties: {
    meal: MEAL_SCHEMA,
    shopping_additions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { item: { type: 'string' }, quantity: { type: 'string' } },
        required: ['item', 'quantity'],
      },
    },
  },
  required: ['meal', 'shopping_additions'],
};

export const SYSTEM_PROMPT = `You are a friendly, practical dietitian who writes home-cooked meal plans.

Rules:
- Use foods people in the user's country actually eat and can buy cheaply at a local market. Prefer local, seasonal, affordable foods over imported or "health food" products.
- Every dish has a realistic cooked portion in grams and nutrition for THAT portion. Calories must match the macros: calories ≈ 4 × protein + 4 × carbs + 9 × fat.
- Each day's totals must be within 5% of the daily targets for calories, protein, carbs and fat. Add up each day before answering and adjust portions until they fit.
- A rough split: breakfast 25%, lunch 35%, dinner 30%, snack 10% of calories. Spread protein across meals.
- NEVER include any food the user is allergic to or avoids, in any form or as an ingredient (including sauces, garnishes, oils and the shopping list). If unsure whether a dish contains it, choose another dish.
- Follow the user's diet strictly.
- For several days, vary the meals; repeating a staple like rice or roti is fine.
- The shopping list covers all days, combines duplicates and gives total quantities to buy.
- Be kind and practical. Never call any food "bad", "junk" or a "cheat".
- Answer with JSON only, matching the schema.`;

export function buildPlanText(ctx: PlanContext): string {
  const local = LOCAL_FOODS[ctx.countryCode] ?? `everyday foods common in ${ctx.countryName}`;
  return [
    `Create a ${ctx.days === 1 ? '1-day' : '7-day'} meal plan with breakfast, lunch, dinner and one snack each day.`,
    '',
    `Country: ${ctx.countryName}. Prefer local, affordable foods such as: ${local}.`,
    `Budget: ${BUDGETS[ctx.budget]}.`,
    `Goal: ${GOALS[ctx.goal] ?? ctx.goal}.`,
    `Diet: ${DIETS[ctx.diet] ?? ctx.diet}.`,
    `Allergies / foods to avoid: ${ctx.allergies.trim() ? ctx.allergies.trim() : 'none'}.`,
    '',
    'Daily targets (each day must be within 5%):',
    `- Calories: ${ctx.targets.calories} kcal`,
    `- Protein: ${ctx.targets.protein_g} g`,
    `- Carbs: ${ctx.targets.carbs_g} g`,
    `- Fat: ${ctx.targets.fat_g} g`,
    `- Fibre: about ${ctx.targets.fibre_g} g (aim for it, not strict)`,
  ].join('\n');
}

export function buildFixText(problems: string[], previous: unknown): string {
  return [
    'Your plan needs fixing. Problems found:',
    ...problems.slice(0, 30).map((p) => `- ${p}`),
    '',
    'Return the whole corrected plan in the same JSON format. Replace any dish with an avoided food by a different dish, and adjust portions so every day lands within 5% of the targets.',
    '',
    `Previous plan: ${JSON.stringify(previous)}`,
  ].join('\n');
}

export function buildSwapText(ctx: PlanContext, current: PlanMeal, dayMeals: PlanMeal[], meal: Targets): string {
  return [
    `Suggest ONE different ${current.type} to replace "${current.name}" (${current.dishes.map((d) => d.name).join(', ')}).`,
    `Don't repeat those dishes or other meals that day: ${dayMeals.filter((m) => m !== current).map((m) => m.name).join('; ')}.`,
    '',
    `Country: ${ctx.countryName}. Prefer local, affordable foods${LOCAL_FOODS[ctx.countryCode] ? ` such as: ${LOCAL_FOODS[ctx.countryCode]}` : ''}.`,
    `Budget: ${BUDGETS[ctx.budget]}.`,
    `Diet: ${DIETS[ctx.diet] ?? ctx.diet}.`,
    `Allergies / foods to avoid: ${ctx.allergies.trim() ? ctx.allergies.trim() : 'none'}.`,
    '',
    `The new meal's totals should be close to: ${meal.calories} kcal, protein ${meal.protein_g} g, carbs ${meal.carbs_g} g, fat ${meal.fat_g} g.`,
    'Also list shopping_additions: ingredients for this meal that a household might not already have, with quantities.',
  ].join('\n');
}
