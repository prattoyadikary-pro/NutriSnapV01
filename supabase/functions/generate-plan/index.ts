// Supabase Edge Function "generate-plan": AI meal plans with Google Gemini (free tier works).
//
// POST { mode: 'plan', days: 1 | 7, budget: 'low'|'medium'|'high', targets, timeZone }
//   → checks the login and the free limit (FREE_WEEKLY_PLANS per 7 days, default 1), asks Gemini
//     for a plan as JSON, validates it, rebalances portions so each day is within ~5% of the
//     targets, checks for allergy foods, asks Gemini to fix anything still wrong, and saves the
//     plan in public.meal_plans.
// POST { mode: 'swap', planId, day, meal }
//   → replaces one meal with a new option of about the same nutrition (FREE_SWAPS_PER_PLAN, default 10).
//
// Secrets: GEMINI_API_KEY (required, shared with analyze-meal), GEMINI2_API_KEY (optional backup when it's used up), GEMINI_PLAN_MODEL or GEMINI_MODEL
// (optional), FREE_WEEKLY_PLANS, FREE_SWAPS_PER_PLAN (optional).
// Deploy: npx supabase functions deploy generate-plan --no-verify-jwt (the function checks the login).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { fallbackModel, isBusy, sendWithBackupKey } from '../_shared/geminiKey.ts';

import {
  allergyProblems,
  dayTotals,
  parseModelText,
  rebalanceDishes,
  rebalancePlan,
  reviewPlan,
  sumDishes,
  validateMeal,
  validatePlan,
  type Plan,
  type PlanMeal,
  type ShoppingItem,
  type Targets,
} from './plan.ts';
import {
  buildFixText,
  buildPlanText,
  buildSwapText,
  MEDICAL_NOTE,
  PLAN_SCHEMA,
  SWAP_SCHEMA,
  SYSTEM_PROMPT,
  type Budget,
  type PlanContext,
} from './prompt.ts';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_TIME_ZONE = 'Asia/Dhaka';
/** Stop asking for fixes after this long, so the request finishes in time. */
const FIX_DEADLINE_MS = 80_000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function fail(status: number, error: string, message: string, extra: Record<string, unknown> = {}) {
  return json({ error, message, ...extra }, status);
}

class PlanError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const BUSY = 'Meal planning is busy right now. Please try again in a minute.';
const FAILED = "Sorry, we couldn't make a plan this time. Please try again.";
const NOT_SET_UP = "Meal planning isn't set up correctly yet. Please try again later.";

function getSecretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch {
      // fall through
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new Error('No secret key available to the function');
}

function intEnv(name: string, fallback: number): number {
  const n = Number(Deno.env.get(name) ?? fallback);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function localDate(timeZone: unknown): string {
  const format = (tz: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (typeof timeZone === 'string' && timeZone.length <= 64) {
    try {
      return format(timeZone);
    } catch {
      // invalid: default below
    }
  }
  return format(DEFAULT_TIME_ZONE);
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Targets come from the app (worked out from the profile); keep them in sane ranges. */
function readTargets(raw: unknown): (Targets & { fibre_g: number }) | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null);
  const calories = num(r.calories, 1000, 6000);
  const protein_g = num(r.proteinG, 30, 400);
  const carbs_g = num(r.carbsG, 30, 900);
  const fat_g = num(r.fatG, 20, 300);
  const fibre_g = num(r.fibreG, 10, 90) ?? 25;
  if (calories === null || protein_g === null || carbs_g === null || fat_g === null) return null;
  return { calories, protein_g, carbs_g, fat_g, fibre_g };
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------
type Turn = { role: 'user' | 'model'; text: string };

async function askGemini(turns: Turn[], schema: unknown, maxOutputTokens: number): Promise<unknown> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new PlanError(503, 'not_configured', NOT_SET_UP);
  const model = Deno.env.get('GEMINI_PLAN_MODEL') || Deno.env.get('GEMINI_MODEL') || DEFAULT_MODEL;
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens },
  };
  // Falls back to GEMINI2_API_KEY when the main key is used up.
  const send = (b: unknown, m = model) =>
    sendWithBackupKey(apiKey, (key) =>
      fetch(`${GEMINI_URL}/${encodeURIComponent(m)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(b),
      }),
    );

  let res = await send(body);
  if (res.status === 500 || res.status === 503) {
    await new Promise((r) => setTimeout(r, 1500));
    res = await send(body);
  }
  // Still overloaded ("high demand"): try the backup model once.
  const backup = isBusy(res.status) ? fallbackModel(model) : null;
  if (backup) {
    console.warn(`Gemini ${model} busy (${res.status}); trying ${backup}.`);
    res = await send(body, backup);
  }
  if (res.status === 400) {
    const detail = await res.text();
    if (/API_KEY_INVALID|API key not valid/i.test(detail)) {
      console.error('Gemini key problem (check GEMINI_API_KEY):', detail.slice(0, 300));
      throw new PlanError(503, 'not_configured', NOT_SET_UP);
    }
    // Fall back to plain JSON mode with the schema in the prompt.
    console.warn('Gemini rejected the schema request, retrying without schema:', detail.slice(0, 300));
    const last = turns.length - 1;
    res = await send({
      ...body,
      contents: turns.map((t, i) => ({
        role: t.role,
        parts: [{ text: i === last ? `${t.text}\n\nJSON schema to follow exactly: ${JSON.stringify(schema)}` : t.text }],
      })),
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens },
    });
  }
  if (res.status === 429 || res.status === 500 || res.status === 503) {
    console.warn('Gemini busy or rate limited', res.status, (await res.text()).slice(0, 300));
    throw new PlanError(503, 'busy', BUSY);
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    console.error('Gemini setup problem', res.status, (await res.text()).slice(0, 300));
    throw new PlanError(503, 'not_configured', NOT_SET_UP);
  }
  if (!res.ok) {
    console.error('Gemini error', res.status, (await res.text()).slice(0, 500));
    throw new PlanError(502, 'api_error', FAILED);
  }
  const result = await res.json();
  const candidate = result?.candidates?.[0];
  if (result?.promptFeedback?.blockReason || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST'].includes(candidate?.finishReason)) {
    throw new PlanError(422, 'refused', FAILED);
  }
  if (candidate?.finishReason === 'MAX_TOKENS') throw new Error('the answer was cut off');
  const text: string = (candidate?.content?.parts ?? [])
    .filter((p: { text?: string; thought?: boolean }) => typeof p.text === 'string' && !p.thought)
    .map((p: { text: string }) => p.text)
    .join('');
  return parseModelText(text);
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------
async function makePlan(ctx: PlanContext): Promise<{ plan: Plan; remaining: string[] }> {
  const started = Date.now();
  const maxTokens = ctx.days === 1 ? 8192 : 32768;
  const turns: Turn[] = [{ role: 'user', text: buildPlanText(ctx) }];
  const maxRounds = ctx.days === 1 ? 3 : 2;
  let best: { plan: Plan; problems: string[] } | null = null;

  for (let round = 0; round < maxRounds; round++) {
    if (round > 0 && Date.now() - started > FIX_DEADLINE_MS) break;
    let raw: unknown;
    try {
      raw = await askGemini(turns, PLAN_SCHEMA, maxTokens);
    } catch (e) {
      if (e instanceof PlanError) throw e;
      console.warn(`Round ${round + 1}: unusable answer:`, String(e));
      turns.push({ role: 'user', text: `That answer was unusable (${String(e).slice(0, 100)}). Reply with the complete plan as valid JSON.` });
      continue;
    }
    const checked = validatePlan(raw, ctx.days);
    if (!checked.ok) {
      console.warn(`Round ${round + 1}: invalid plan:`, checked.reason);
      turns.push({ role: 'model', text: JSON.stringify(raw).slice(0, 60_000) });
      turns.push({ role: 'user', text: `The plan is invalid: ${checked.reason}. Return the complete corrected plan as JSON.` });
      continue;
    }
    // Fix portions ourselves first: it's exact and costs nothing.
    const plan = rebalancePlan(checked.value, ctx.targets);
    const problems = reviewPlan(plan, ctx.targets, ctx.allergies);
    const allergic = allergyProblems(plan, ctx.allergies).length > 0;
    if (!allergic && (!best || problems.length < best.problems.length)) best = { plan, problems };
    if (problems.length === 0) break;
    console.warn(`Round ${round + 1}: ${problems.length} problem(s):`, problems.slice(0, 5).join(' | '));
    turns.splice(1);
    turns.push({ role: 'user', text: buildFixText(problems, plan) });
  }
  // Never return a plan with an allergy food in it.
  if (!best) throw new PlanError(502, 'invalid_plan', FAILED);
  return { plan: best.plan, remaining: best.problems };
}

type StoredPlan = Plan & {
  targets: Targets & { fibre_g: number };
  medical_note: string;
  /** Days still more than ~5% off target after all fixes (should be rare). */
  off_target_days: number[];
};

function toStored(plan: Plan, targets: StoredPlan['targets']): StoredPlan {
  const off = plan.days
    .map((d, i) => ({ i, t: dayTotals(d) }))
    .filter(({ t }) => Math.abs(t.calories - targets.calories) > targets.calories * 0.05)
    .map(({ i }) => i);
  return { ...plan, targets, medical_note: MEDICAL_NOTE, off_target_days: off };
}

function mergeShopping(list: ShoppingItem[], additions: unknown): ShoppingItem[] {
  if (!Array.isArray(additions)) return list;
  const out = [...list];
  for (const a of additions.slice(0, 10)) {
    if (typeof a !== 'object' || a === null) continue;
    const item = typeof (a as ShoppingItem).item === 'string' ? (a as ShoppingItem).item.trim().slice(0, 60) : '';
    if (!item || out.some((s) => s.item.toLowerCase() === item.toLowerCase())) continue;
    const quantity = typeof (a as ShoppingItem).quantity === 'string' ? (a as ShoppingItem).quantity.trim().slice(0, 40) : '';
    out.push({ item, quantity });
  }
  return out.slice(0, 100);
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Method not allowed');

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return fail(401, 'not_logged_in', 'Please log in again.');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, getSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return fail(401, 'not_logged_in', 'Please log in again.');
  const userId = auth.user.id;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'bad_request', 'Invalid request.');
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('country_code, diet, allergies, goal')
    .eq('id', userId)
    .maybeSingle();
  if (profileError || !profile) return fail(400, 'no_profile', 'Please finish setting up your profile first.');

  try {
    if (body.mode === 'swap') return await swapMeal(admin, userId, body, profile);
    return await newPlan(admin, userId, body, profile);
  } catch (e) {
    if (e instanceof PlanError) return fail(e.status, e.code, e.message);
    console.error('generate-plan failed:', e);
    return fail(500, 'server_error', FAILED);
  }
});

type ProfileBits = { country_code: string; diet: string; allergies: string; goal: string };

async function newPlan(admin: SupabaseClient, userId: string, body: Record<string, unknown>, profile: ProfileBits) {
  const days = body.days === 7 ? 7 : body.days === 1 ? 1 : null;
  const budget = (['low', 'medium', 'high'] as const).find((b) => b === body.budget) ?? null;
  const targets = readTargets(body.targets);
  if (!days || !budget || !targets) return fail(400, 'bad_request', 'Invalid request.');

  // Free limit: plans in the last 7 days (kept in plan_usage, so deleting plans doesn't reset it).
  const limit = intEnv('FREE_WEEKLY_PLANS', 1);
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const { data: recent, error: usageError } = await admin
    .from('plan_usage')
    .select('created_at')
    .eq('user_id', userId)
    .eq('kind', 'plan')
    .gte('created_at', since)
    .order('created_at', { ascending: true });
  if (usageError) {
    console.error('plan_usage failed (has the plans migration been run?)', usageError);
    return fail(500, 'server_error', FAILED);
  }
  if ((recent?.length ?? 0) >= limit) {
    const next = new Date(new Date(recent![0].created_at).getTime() + 7 * 24 * 3600 * 1000);
    return fail(429, 'weekly_limit', `Free accounts can make ${limit} meal plan${limit === 1 ? '' : 's'} a week. You can make a new one on ${next.toDateString()}.`, {
      next_available: next.toISOString(),
    });
  }
  // Claim the slot first so two taps can't both get a plan; give it back if we fail.
  const { data: usage, error: claimError } = await admin
    .from('plan_usage')
    .insert({ user_id: userId, kind: 'plan' })
    .select('id')
    .single();
  if (claimError) {
    console.error('Claiming plan slot failed', claimError);
    return fail(500, 'server_error', FAILED);
  }

  try {
    const code = (profile.country_code ?? 'BD').toUpperCase();
    const ctx: PlanContext = {
      days,
      budget,
      targets,
      goal: profile.goal,
      countryName: countryName(code),
      countryCode: code,
      diet: profile.diet,
      allergies: profile.allergies ?? '',
    };
    const { plan, remaining } = await makePlan(ctx);
    if (remaining.length) console.warn('Saving plan with remaining issues:', remaining.join(' | '));
    const stored = toStored(plan, targets);
    const { data: row, error: saveError } = await admin
      .from('meal_plans')
      .insert({ user_id: userId, start_date: localDate(body.timeZone), plan: { ...stored, budget }, days, budget })
      .select('id, start_date, days, budget, plan, created_at')
      .single();
    if (saveError) throw saveError;
    await admin.from('plan_usage').update({ plan_id: row.id }).eq('id', usage.id);
    return json({ plan: row });
  } catch (e) {
    await admin.from('plan_usage').delete().eq('id', usage.id);
    throw e;
  }
}

async function swapMeal(admin: SupabaseClient, userId: string, body: Record<string, unknown>, profile: ProfileBits) {
  const planId = typeof body.planId === 'string' && /^[0-9a-f-]{36}$/i.test(body.planId) ? body.planId : null;
  const dayIndex = Number.isInteger(body.day) ? (body.day as number) : -1;
  const mealIndex = Number.isInteger(body.meal) ? (body.meal as number) : -1;
  if (!planId) return fail(400, 'bad_request', 'Invalid request.');

  const { data: row } = await admin
    .from('meal_plans')
    .select('id, user_id, budget, plan')
    .eq('id', planId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!row) return fail(404, 'not_found', 'That plan was not found.');
  const stored = row.plan as StoredPlan;
  const current = stored.days?.[dayIndex]?.meals?.[mealIndex];
  if (!current) return fail(400, 'bad_request', 'Invalid request.');

  const limit = intEnv('FREE_SWAPS_PER_PLAN', 10);
  const { count } = await admin
    .from('plan_usage')
    .select('id', { count: 'exact', head: true })
    .eq('plan_id', planId)
    .eq('kind', 'swap');
  if ((count ?? 0) >= limit) return fail(429, 'swap_limit', `You've used all ${limit} swaps for this plan.`);
  const { data: usage, error: claimError } = await admin
    .from('plan_usage')
    .insert({ user_id: userId, kind: 'swap', plan_id: planId })
    .select('id')
    .single();
  if (claimError) return fail(500, 'server_error', FAILED);

  try {
    const code = (profile.country_code ?? 'BD').toUpperCase();
    const ctx: PlanContext = {
      days: 1,
      budget: (row.budget as Budget) ?? 'medium',
      targets: stored.targets,
      goal: profile.goal,
      countryName: countryName(code),
      countryCode: code,
      diet: profile.diet,
      allergies: profile.allergies ?? '',
    };
    const t = sumDishes(current.dishes);
    const mealTargets: Targets = { calories: t.calories, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g };
    const turns: Turn[] = [{ role: 'user', text: buildSwapText(ctx, current, stored.days[dayIndex].meals, mealTargets) }];

    let replacement: PlanMeal | null = null;
    let additions: unknown = [];
    for (let attempt = 0; attempt < 2 && !replacement; attempt++) {
      let raw: { meal?: unknown; shopping_additions?: unknown };
      try {
        raw = (await askGemini(turns, SWAP_SCHEMA, 4096)) as typeof raw;
      } catch (e) {
        if (e instanceof PlanError) throw e;
        turns.push({ role: 'user', text: 'That answer was unusable. Reply with valid JSON.' });
        continue;
      }
      const meal = validateMeal(raw?.meal, 'the meal');
      if (!meal.ok) {
        turns.push({ role: 'user', text: `Invalid: ${meal.reason}. Try again.` });
        continue;
      }
      const fixed: PlanMeal = { ...meal.value, type: current.type, dishes: rebalanceDishes(meal.value.dishes, mealTargets) };
      const allergy = allergyProblems({ days: [{ meals: [fixed] }], shopping_list: [] }, ctx.allergies);
      if (allergy.length) {
        turns.push({ role: 'user', text: `That meal contains foods the user must avoid (${allergy.join('; ')}). Suggest a different meal.` });
        continue;
      }
      replacement = fixed;
      additions = raw.shopping_additions;
    }
    if (!replacement) throw new PlanError(502, 'invalid_plan', "Sorry, we couldn't find another option. Please try again.");

    const days = stored.days.map((d, di) =>
      di !== dayIndex ? d : { meals: d.meals.map((m, mi) => (mi === mealIndex ? replacement! : m)) },
    );
    const updated = { ...toStored({ days, shopping_list: mergeShopping(stored.shopping_list, additions), tips: stored.tips }, stored.targets), budget: row.budget };
    const { data: saved, error: saveError } = await admin
      .from('meal_plans')
      .update({ plan: updated })
      .eq('id', planId)
      .select('id, start_date, days, budget, plan, created_at')
      .single();
    if (saveError) throw saveError;
    return json({ plan: saved, swaps_left: Math.max(0, limit - (count ?? 0) - 1) });
  } catch (e) {
    await admin.from('plan_usage').delete().eq('id', usage.id);
    throw e;
  }
}
