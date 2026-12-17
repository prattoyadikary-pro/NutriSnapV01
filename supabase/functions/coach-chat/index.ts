// Supabase Edge Function "coach-chat": Peter, the AI nutrition and fitness coach (Google Gemini).
//
// POST { message, timeZone?, lang?: 'en'|'bn', attachment?: { photo_path, items } }
//   → checks the login and the free daily limit (FREE_DAILY_COACH_MESSAGES, default 20), saves the
//     message, loads the user's context and the last 20 messages plus a running summary, and streams
//     Peter's reply as Server-Sent Events:
//       data: {"type":"text","text":"…"}               (repeated, as the words arrive)
//       data: {"type":"card","card":{…}}               (a tool result or a proposal; see cards.ts)
//       data: {"type":"done","remaining":17,"messageId":123,"userMessageId":122,"attachmentCard":{…}?}
//       data: {"type":"error","message":"…"}
//   At the limit it answers 429 JSON { error: 'daily_limit', message }.
// POST { mode: 'resolve', messageId, cardId, status, result? }
//   → records what happened to a card (the user confirmed / cancelled, the app saved it). Free.
// POST { mode: 'places', messageId, cardId, lat, lng }
//   → nearby places for a find_nearby_food card (Google Places, only if GOOGLE_PLACES_API_KEY is set).
//     The location is used for this one request and never stored or logged.
// POST { mode: 'remember', messageId, cardId }
//   → the user tapped Remember on a memory card: saves the fact to coach_memory (max 50). Free.
// POST { mode: 'tip', timeZone?, lang? }
//   → { tip: string | null }: at most one short, kind tip a day for the Today screen (coach_tips). Free.
// Users under 18 get a friendly 403 { error: 'age' } (the Gemini API terms require 18+).
//
// Nothing that saves data runs here: those tools become proposal cards, and the app carries them
// out after the user taps Confirm. Reads run as the user, so Row Level Security applies.
//
// Secrets: GEMINI_COACH_API_KEY (required; separate from the photo-scan key on purpose; GEMINI2_API_KEY is
//   used as a backup when it is used up or its Google project can't use the API),
//   GEMINI_COACH_MODEL, FREE_DAILY_COACH_MESSAGES, GOOGLE_PLACES_API_KEY (all optional).
// Users whose app_metadata.plan is "premium" (server-set only) have no daily limit.
// The personality and rules are in prompt.ts. Deploy:
//   npx supabase functions deploy coach-chat --no-verify-jwt   (the function checks the login itself)
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { applyMatches, type FoodMatchRow } from '../analyze-meal/match.ts';
import { fallbackModel, isBusy, sendWithBackupKey } from '../_shared/geminiKey.ts';
import { distanceMeters, sumItems, type Card, type CardItem, type CardStatus, type Place, type Totals } from './cards.ts';
import {
  AWAITING_CONFIRMATION,
  CALORIE_FLOOR,
  checkItems,
  checkToolArgs,
  describeReminders,
  formatContext,
  GLASS_ML,
  HISTORY_MESSAGES,
  isKindTip,
  MAX_MEMORIES,
  mergeParts,
  needsCare,
  readSse,
  SUMMARY_BATCH,
  toContents,
  TOOL_DECLARATIONS,
  visibleText,
  type CoachContext,
  type ItemArg,
  type Part,
  type StoredMessage,
  type ToolArgs,
  type ToolCallRecord,
} from './coach.ts';
import { AGE_MESSAGES, CARE_MODE_NOTE, COACH_PROMPT, ERROR_MESSAGES, fill, LIMIT_MESSAGES, MEMORY_FULL_MESSAGES, SUMMARY_PROMPT, TIP_PROMPT } from './prompt.ts';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const PLACES_URL = 'https://places.googleapis.com/v1/places:searchText';
const DEFAULT_TIME_ZONE = 'Asia/Dhaka';
const MAX_MESSAGE_CHARS = 2000;
/** Tool rounds per reply (each round is one more Gemini call). */
const MAX_TOOL_ROUNDS = 4;
const MAX_OUTPUT_TOKENS = 1024;
/** Places searches allowed per find_nearby_food card (a retry or two). */
const MAX_PLACES_FETCHES = 2;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Lang = 'en' | 'bn';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function keyFrom(jsonEnv: string, legacyEnv: string): string {
  const keys = Deno.env.get(jsonEnv);
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch {
      // fall through
    }
  }
  const legacy = Deno.env.get(legacyEnv);
  if (legacy) return legacy;
  throw new Error(`No ${jsonEnv} / ${legacyEnv} available to the function`);
}

function intEnv(name: string, fallback: number): number {
  const n = Number(Deno.env.get(name) ?? fallback);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function zoneOf(timeZone: unknown): string {
  if (typeof timeZone === 'string' && timeZone.length <= 64) {
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone });
      return timeZone;
    } catch {
      // invalid
    }
  }
  return DEFAULT_TIME_ZONE;
}

function localParts(tz: string, date = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long' }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  return { day, weekday, time };
}

const shiftDay = (day: string, delta: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

class CoachError extends Error {
  constructor(public kind: 'busy' | 'failed' | 'notSetUp') {
    super(kind);
  }
}

const newCardId = () => crypto.randomUUID().slice(0, 8);

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

type MealRow = {
  meal_type: string;
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  total_fibre_g: number;
  meal_items: { food_name: string }[];
};

async function loadContext(db: SupabaseClient, today: string): Promise<{ ctx: CoachContext; countryCode: string } | null> {
  const [profileRes, mealsRes, waterRes, weightsRes, planRes, remindersRes, memoryRes] = await Promise.all([
    db.from('profiles').select('*').maybeSingle(),
    db
      .from('meals')
      .select('meal_type, total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fibre_g, meal_items(food_name)')
      .eq('meal_date', today)
      .order('created_at'),
    db.from('water_logs').select('glasses').eq('log_date', today).maybeSingle(),
    db.from('weight_logs').select('log_date, weight_kg').gte('log_date', shiftDay(today, -30)).order('log_date'),
    db.from('meal_plans').select('start_date, days, plan').lte('start_date', today).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('reminder_settings').select('settings').maybeSingle(),
    db.from('coach_memory').select('fact').order('id').limit(MAX_MEMORIES),
  ]);
  const p = profileRes.data as Record<string, unknown> | null;
  if (!p) return null;

  const meals = ((mealsRes.data ?? []) as MealRow[]).map((m) => ({
    type: m.meal_type,
    items: (m.meal_items ?? []).map((i) => i.food_name),
    calories: Number(m.total_calories),
    proteinG: Number(m.total_protein_g),
    carbs: Number(m.total_carbs_g),
    fat: Number(m.total_fat_g),
    fibre: Number(m.total_fibre_g),
  }));
  const totals = meals.reduce(
    (t, m) => ({ calories: t.calories + m.calories, proteinG: t.proteinG + m.proteinG, carbsG: t.carbsG + m.carbs, fatG: t.fatG + m.fat, fibreG: t.fibreG + m.fibre }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 },
  );

  // Today's meals from the latest plan, if it covers today.
  let plan: CoachContext['plan'] = null;
  const pr = planRes.data as { start_date: string; days: number | null; plan: { days?: { meals?: { type: string; name?: string; dishes?: { name: string; calories: number }[] }[] }[] } } | null;
  if (pr) {
    const index = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${pr.start_date}T12:00:00Z`)) / 86_400_000);
    const day = pr.plan?.days?.[index];
    if (day?.meals) {
      plan = day.meals.map((m) => ({
        type: m.type,
        name: m.name ?? (m.dishes ?? []).map((d) => d.name).join(' + '),
        calories: (m.dishes ?? []).reduce((s, d) => s + (Number(d.calories) || 0), 0),
      }));
    }
  }

  const t = p.targets as Record<string, number> | null;
  const birthYear = Number(p.birth_year);
  const reminderSettings = (remindersRes.data as { settings: unknown } | null)?.settings ?? null;
  const ctx: CoachContext = {
    name: String(p.name ?? 'there'),
    sex: p.sex === 'male' ? 'male' : 'female',
    age: Number(today.slice(0, 4)) - birthYear,
    heightCm: Number(p.height_cm),
    weightKg: Number(p.weight_kg),
    goalWeightKg: p.goal_weight_kg ? Number(p.goal_weight_kg) : null,
    activity: String(p.activity_level),
    goal: String(p.goal),
    pace: (p.pace as string | null) ?? null,
    diet: String(p.diet),
    allergies: String(p.allergies ?? ''),
    country: countryName(String(p.country_code ?? 'BD')),
    targets:
      t && Number.isFinite(t.calories)
        ? { calories: t.calories, proteinG: t.proteinG, carbsG: t.carbsG, fatG: t.fatG, fibreG: t.fibreG, waterMl: t.waterMl }
        : null,
    today: {
      meals: meals.map((m) => ({ type: m.type, items: m.items, calories: m.calories, proteinG: m.proteinG })),
      totals,
      glasses: (waterRes.data as { glasses: number } | null)?.glasses ?? 0,
    },
    weights: ((weightsRes.data ?? []) as { log_date: string; weight_kg: number }[]).map((w) => ({ day: w.log_date, kg: Number(w.weight_kg) })),
    plan,
    reminders: describeReminders(reminderSettings),
    // Missing table (migration not run yet) just means no memories.
    memories: ((memoryRes.data ?? []) as { fact: string }[]).map((m) => m.fact),
  };
  return { ctx, countryCode: String(p.country_code ?? 'BD') };
}


// ---------------------------------------------------------------------------
// Tools (reads run as the user: Row Level Security applies; writes only become proposal cards)
// ---------------------------------------------------------------------------

type ToolOutcome = { ok: boolean; response: Record<string, unknown>; detail: string; card?: Card };

/** Check the model's food estimates against the food database (keeps its grams, uses database values). */
async function matchItems(db: SupabaseClient, items: ItemArg[], countryCode: string): Promise<CardItem[]> {
  const { data, error } = await db.rpc('match_foods', {
    p_items: items.map((i) => ({ name: i.name, local_name: i.local_name })),
    p_country: countryCode,
  });
  if (error) console.warn('match_foods failed', error.message);
  return applyMatches(
    items.map((i) => ({ ...i, confidence: 0.7 })),
    error ? [] : (data as FoodMatchRow[]),
  ).map((r) => ({
    name: r.name,
    local_name: r.local_name,
    grams: r.grams,
    calories: r.calories,
    protein_g: r.protein_g,
    carbs_g: r.carbs_g,
    fat_g: r.fat_g,
    fibre_g: r.fibre_g,
    source: r.source,
    food_id: r.food_id,
    per100: r.per100,
    serving: r.serving,
  }));
}

function targetTotals(ctx: CoachContext): Totals | null {
  const t = ctx.targets;
  return t ? { calories: Math.round(t.calories), protein_g: Math.round(t.proteinG), carbs_g: Math.round(t.carbsG), fat_g: Math.round(t.fatG), fibre_g: Math.round(t.fibreG) } : null;
}

function todayTotals(ctx: CoachContext): Totals {
  const t = ctx.today.totals;
  return { calories: Math.round(t.calories), protein_g: Math.round(t.proteinG), carbs_g: Math.round(t.carbsG), fat_g: Math.round(t.fatG), fibre_g: Math.round(t.fibreG) };
}

type Week = Extract<Card, { kind: 'week' }>['payload'];

/** The last 7 days (today included): calories, protein, water and meals per day, and averages. */
async function loadWeek(db: SupabaseClient, today: string, ctx: CoachContext): Promise<Week> {
  const from = shiftDay(today, -6);
  const [mealsRes, waterRes] = await Promise.all([
    db.from('meals').select('meal_date, total_calories, total_protein_g').gte('meal_date', from).lte('meal_date', today),
    db.from('water_logs').select('log_date, glasses').gte('log_date', from).lte('log_date', today),
  ]);
  if (mealsRes.error) throw mealsRes.error;
  const days = Array.from({ length: 7 }, (_, i) => ({ day: shiftDay(from, i), calories: 0, protein_g: 0, glasses: 0, meals: 0 }));
  const byDay = new Map(days.map((d) => [d.day, d]));
  for (const m of (mealsRes.data ?? []) as Record<string, string | number>[]) {
    const d = byDay.get(String(m.meal_date));
    if (!d) continue;
    d.meals++;
    d.calories += Math.round(Number(m.total_calories));
    d.protein_g += Math.round(Number(m.total_protein_g));
  }
  for (const w of (waterRes.data ?? []) as { log_date: string; glasses: number }[]) {
    const d = byDay.get(w.log_date);
    if (d) d.glasses = w.glasses;
  }
  const logged = days.filter((d) => d.meals > 0);
  const avg = (k: 'calories' | 'protein_g' | 'glasses', list: typeof days) => (list.length ? Math.round(list.reduce((s, d) => s + d[k], 0) / list.length) : 0);
  return {
    days,
    averages: { calories: avg('calories', logged), protein_g: avg('protein_g', logged), glasses: avg('glasses', days.filter((d) => d.glasses > 0)) },
    targets: ctx.targets ? { calories: Math.round(ctx.targets.calories), protein_g: Math.round(ctx.targets.proteinG), glasses: Math.ceil(ctx.targets.waterMl / GLASS_ML) } : null,
    days_logged: logged.length,
  };
}

async function runTool(db: SupabaseClient, call: ToolArgs, ctx: CoachContext, countryCode: string, today: string): Promise<ToolOutcome> {
  const id = newCardId();
  switch (call.name) {
    case 'find_nearby_food':
      return {
        ok: true,
        response: { status: 'shown', note: 'The app will ask for location and show nearby places on the card. You do not get the location or the list. Do not invent places.' },
        detail: `Searching for ${call.query} nearby`,
        card: { id, kind: 'nearby', status: 'pending', payload: { query: call.query, places: !!Deno.env.get('GOOGLE_PLACES_API_KEY') } },
      };
    case 'get_directions':
      return {
        ok: true,
        response: { status: 'button_shown' },
        detail: `Directions to ${call.place_name}`,
        card: { id, kind: 'directions', status: 'done', payload: { name: call.place_name, place_id: call.place_id, address: call.address } },
      };
    case 'open_screen':
      return { ok: true, response: { status: 'opening', screen: call.screen }, detail: `Opened ${call.screen}`, card: { id, kind: 'nav', status: 'done', payload: { screen: call.screen } } };
    case 'log_water':
      return {
        ok: true,
        response: AWAITING_CONFIRMATION,
        detail: `Proposed logging ${call.glasses} glass${call.glasses === 1 ? '' : 'es'} of water`,
        card: { id, kind: 'confirm', action: 'log_water', status: 'pending', payload: { glasses: call.glasses } },
      };
    case 'log_weight':
      return {
        ok: true,
        response: AWAITING_CONFIRMATION,
        detail: `Proposed saving weight ${call.weight_kg} kg`,
        card: { id, kind: 'confirm', action: 'log_weight', status: 'pending', payload: { weight_kg: call.weight_kg } },
      };
    case 'set_reminder':
      return {
        ok: true,
        response: AWAITING_CONFIRMATION,
        detail: `Proposed ${call.change.enabled ? 'turning on' : 'turning off'} the ${call.change.target} reminder`,
        card: { id, kind: 'confirm', action: 'set_reminder', status: 'pending', payload: call.change },
      };
    case 'create_meal_plan':
      return {
        ok: true,
        response: AWAITING_CONFIRMATION,
        detail: `Proposed a ${call.days}-day meal plan`,
        card: { id, kind: 'confirm', action: 'create_meal_plan', status: 'pending', payload: { days: call.days, budget: call.budget } },
      };
    case 'log_meal': {
      const items = await matchItems(db, call.items, countryCode);
      const totals = sumItems(items);
      return {
        ok: true,
        response: { ...AWAITING_CONFIRMATION, estimated_total: totals, checked_against_database: items.filter((i) => i.source === 'database').map((i) => i.name) },
        detail: `Proposed logging ${call.meal_type}: ${items.map((i) => i.name).join(', ')} (~${totals.calories} kcal)`,
        card: { id, kind: 'confirm', action: 'log_meal', status: 'pending', payload: { meal_type: call.meal_type, description: call.description, items, totals } },
      };
    }
    case 'suggest_meal': {
      const items = await matchItems(db, call.items, countryCode);
      const totals = sumItems(items);
      const target = ctx.targets?.calories ?? null;
      const before = target !== null ? Math.round(target - ctx.today.totals.calories) : null;
      const after = before !== null ? before - totals.calories : null;
      return {
        ok: true,
        response: {
          status: 'card_shown_with_log_it_button',
          meal_totals: totals,
          calories_left_before: before,
          calories_left_after: after,
          protein_left_after: ctx.targets ? Math.round(ctx.targets.proteinG - ctx.today.totals.proteinG - totals.protein_g) : null,
          note: after !== null && target !== null && after < -0.1 * target ? 'This goes clearly above today\'s target: suggest a smaller portion kindly, without guilt.' : 'Fits today.',
        },
        detail: `Suggested ${call.meal_name} (~${totals.calories} kcal)`,
        card: {
          id,
          kind: 'meal',
          status: 'pending',
          payload: { meal_type: call.meal_type, name: call.meal_name, craving: call.craving, items, totals, remaining_before: before, remaining_after: after },
        },
      };
    }
    case 'get_today_summary': {
      const totals = todayTotals(ctx);
      const targets = targetTotals(ctx);
      const waterGoal = ctx.targets ? Math.ceil(ctx.targets.waterMl / GLASS_ML) : null;
      return {
        ok: true,
        response: {
          eaten: totals,
          targets,
          left: targets ? { calories: targets.calories - totals.calories, protein_g: targets.protein_g - totals.protein_g, fibre_g: targets.fibre_g - totals.fibre_g } : null,
          water_glasses: ctx.today.glasses,
          water_goal_glasses: waterGoal,
          meals_logged: ctx.today.meals.length,
        },
        detail: "Today's summary",
        card: { id, kind: 'today', status: 'done', payload: { totals, targets, glasses: ctx.today.glasses, water_goal: waterGoal, meals: ctx.today.meals.length } },
      };
    }
    case 'get_weekly_summary': {
      const week = await loadWeek(db, today, ctx);
      return {
        ok: true,
        response: { days: week.days, averages_on_logged_days: week.averages, targets: week.targets, days_logged: week.days_logged },
        detail: 'Weekly summary',
        card: { id, kind: 'week', status: 'done', payload: week },
      };
    }
    case 'remember_fact':
      return {
        ok: true,
        response: { status: 'shown_to_user_for_confirmation', note: 'Nothing is saved yet. Say in a few words that you can remember this if they tap Remember.' },
        detail: `Offered to remember: ${call.fact}`,
        card: { id, kind: 'memory', status: 'pending', payload: { fact: call.fact } },
      };
    case 'search_food': {
      const { data, error } = await db.rpc('search_foods', { q: call.query, p_country: countryCode, p_limit: 5 });
      if (error) throw error;
      const rows = (data ?? []) as Record<string, unknown>[];
      return {
        ok: true,
        response: {
          results: rows.map((r) => ({
            name: r.name,
            local_names: r.local_names,
            per_100g: { calories: r.calories, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g, fibre_g: r.fibre_g },
            serving: r.serving_size ? `${r.serving_size} ${r.serving_unit ?? 'g'}` : null,
          })),
        },
        detail: `Looked up "${call.query}"`,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Cards stored with messages (resolve, places)
// ---------------------------------------------------------------------------

type CardRef = { record: ToolCallRecord[]; index: number; card: Card };

async function findCard(admin: SupabaseClient, userId: string, messageId: unknown, cardId: unknown): Promise<CardRef | null> {
  if (!Number.isInteger(messageId) || typeof cardId !== 'string' || cardId.length > 20) return null;
  const { data } = await admin.from('coach_messages').select('tool_calls').eq('id', messageId).eq('user_id', userId).maybeSingle();
  const record = ((data as { tool_calls: ToolCallRecord[] | null } | null)?.tool_calls ?? []) as ToolCallRecord[];
  const index = record.findIndex((t) => t.card?.id === cardId);
  return index >= 0 ? { record, index, card: record[index].card! } : null;
}

async function saveCard(admin: SupabaseClient, userId: string, messageId: number, ref: CardRef, card: Card) {
  const record = ref.record.map((t, i) => (i === ref.index ? { ...t, card, summary: card.result ?? t.summary } : t));
  await admin.from('coach_messages').update({ tool_calls: record }).eq('id', messageId).eq('user_id', userId);
}

const RESOLVABLE: CardStatus[] = ['confirmed', 'cancelled', 'failed', 'done'];

async function resolveCard(admin: SupabaseClient, userId: string, body: Record<string, unknown>) {
  const ref = await findCard(admin, userId, body.messageId, body.cardId);
  if (!ref) return json({ error: 'not_found', message: 'Card not found.' }, 404);
  const status = RESOLVABLE.find((s) => s === body.status);
  if (!status) return json({ error: 'bad_request', message: 'Invalid status.' }, 400);
  if (ref.card.status !== 'pending') return json({ ok: true, card: ref.card });
  const result = typeof body.result === 'string' ? body.result.trim().slice(0, 200) : undefined;
  const card = { ...ref.card, status, ...(result ? { result } : {}) } as Card;
  await saveCard(admin, userId, body.messageId as number, ref, card);
  return json({ ok: true, card });
}

async function nearbyPlaces(admin: SupabaseClient, userId: string, body: Record<string, unknown>) {
  const ref = await findCard(admin, userId, body.messageId, body.cardId);
  if (!ref || ref.card.kind !== 'nearby') return json({ error: 'not_found', message: 'Card not found.' }, 404);
  const lat = typeof body.lat === 'number' && Math.abs(body.lat) <= 90 ? body.lat : null;
  const lng = typeof body.lng === 'number' && Math.abs(body.lng) <= 180 ? body.lng : null;
  if (lat === null || lng === null) return json({ error: 'bad_request', message: 'Invalid location.' }, 400);
  const fetches = ((ref.card as Card & { fetches?: number }).fetches ?? 0) + 1;
  if (fetches > MAX_PLACES_FETCHES) return json({ error: 'limit', message: 'Please ask Peter again for a new search.' }, 429);

  const key = Deno.env.get('GOOGLE_PLACES_API_KEY');
  const query = ref.card.payload.query;
  let results: Place[] = [];
  if (key) {
    const res = await fetch(PLACES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.currentOpeningHours,places.googleMapsUri',
      },
      body: JSON.stringify({ textQuery: query, pageSize: 10, locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 5000 } } }),
    });
    if (!res.ok) {
      // Never log the request body (it contains the location).
      console.warn('Places search failed', res.status, (await res.text()).slice(0, 300));
    } else {
      const data = (await res.json()) as { places?: Record<string, unknown>[] };
      results = (data.places ?? [])
        .map((p): Place => {
          const loc = p.location as { latitude?: number; longitude?: number } | undefined;
          const hours = p.currentOpeningHours as { openNow?: boolean } | undefined;
          return {
            id: String(p.id ?? ''),
            name: String((p.displayName as { text?: string } | undefined)?.text ?? ''),
            address: typeof p.formattedAddress === 'string' ? p.formattedAddress : null,
            rating: typeof p.rating === 'number' ? p.rating : null,
            ratings: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
            open_now: typeof hours?.openNow === 'boolean' ? hours.openNow : null,
            distance_m: typeof loc?.latitude === 'number' && typeof loc?.longitude === 'number' ? distanceMeters({ lat, lng }, { lat: loc.latitude, lng: loc.longitude }) : null,
            maps_url: typeof p.googleMapsUri === 'string' ? p.googleMapsUri : null,
          };
        })
        .filter((p) => p.name)
        .sort((a, b) => (a.distance_m ?? 1e9) - (b.distance_m ?? 1e9))
        .slice(0, 5);
    }
  }
  // Save only a short summary on the card: never the location, and not the list.
  const result = key ? `Found ${results.length} ${query} place${results.length === 1 ? '' : 's'} nearby` : `Offered Google Maps search for ${query}`;
  const card = { ...ref.card, status: 'done', result, fetches } as Card;
  await saveCard(admin, userId, body.messageId as number, ref, card);
  return json({ configured: !!key, results });
}


// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

async function geminiFetch(path: string, body: unknown, apiKey: string): Promise<Response> {
  // Falls back to GEMINI2_API_KEY when the coach key is used up or its project can't use Gemini.
  const send = (p = path) =>
    sendWithBackupKey(apiKey, (key) =>
      fetch(`${GEMINI_URL}/${p}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
      }),
    );
  let res = await send();
  if (res.status === 500 || res.status === 503) {
    await new Promise((r) => setTimeout(r, 1200));
    res = await send();
  }
  // Still overloaded: try the backup model once. The path starts with the model ("<model>:generateContent").
  const colon = path.indexOf(':');
  const model = decodeURIComponent(path.slice(0, colon));
  const backup = isBusy(res.status) && colon > 0 ? fallbackModel(model) : null;
  if (backup) {
    console.warn(`Gemini ${model} busy (${res.status}); trying ${backup}.`);
    res = await send(encodeURIComponent(backup) + path.slice(colon));
  }
  if (res.ok) return res;
  const detail = (await res.text()).slice(0, 500);
  if (res.status === 429 || res.status >= 500) {
    console.warn('Gemini busy', res.status, detail);
    throw new CoachError('busy');
  }
  if (res.status === 401 || res.status === 403 || res.status === 404 || /API_KEY_INVALID|API key not valid/i.test(detail)) {
    console.error('Gemini setup problem (check GEMINI_COACH_API_KEY / GEMINI_COACH_MODEL):', res.status, detail);
    throw new CoachError('notSetUp');
  }
  console.error('Gemini error', res.status, detail);
  throw new CoachError('failed');
}

type Content = { role: 'user' | 'model'; parts: Part[] };

/** One streamed Gemini call. Calls onText for each new piece of visible text; returns the full model turn. */
type Usage = { prompt: number; output: number };

/**
 * One line per Gemini use, for the Supabase function logs (Edge Functions → coach-chat → Logs).
 * Never includes message text, location or the user's id.
 */
function logUsage(kind: 'reply' | 'tip' | 'summary', model: string, usage: Usage, extra: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ event: 'gemini_usage', kind, model, prompt_tokens: usage.prompt, output_tokens: usage.output, ...extra }));
}

async function streamTurn(
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
  onText: (t: string) => void,
): Promise<{ parts: Part[]; finishReason: string | null; blocked: boolean; usage: Usage }> {
  const res = await geminiFetch(`${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, body, apiKey);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const parts: Part[] = [];
  let buffer = '';
  let finishReason: string | null = null;
  let blocked = false;
  const usage: Usage = { prompt: 0, output: 0 };
  const handle = (data: string) => {
    let chunk: {
      candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.promptFeedback?.blockReason) blocked = true;
    // The last chunk carries the totals for this call.
    if (chunk.usageMetadata) {
      usage.prompt = chunk.usageMetadata.promptTokenCount ?? usage.prompt;
      usage.output = (chunk.usageMetadata.candidatesTokenCount ?? 0) + (chunk.usageMetadata.thoughtsTokenCount ?? 0) || usage.output;
    }
    const cand = chunk.candidates?.[0];
    if (cand?.finishReason) finishReason = cand.finishReason;
    const incoming = cand?.content?.parts ?? [];
    for (const p of incoming) if (typeof p.text === 'string' && p.text && !p.thought && !p.functionCall) onText(p.text);
    mergeParts(parts, incoming);
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const { events, rest } = readSse(buffer);
    buffer = rest;
    events.forEach(handle);
  }
  readSse(`${buffer}\n\n`).events.forEach(handle);
  if (finishReason && ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(finishReason)) blocked = true;
  return { parts, finishReason, blocked, usage };
}

/** Update the running summary with messages that have left the 20-message window (cheap, not streamed). */
async function updateSummary(admin: SupabaseClient, userId: string, model: string, apiKey: string) {
  const { data: sum } = await admin.from('coach_summaries').select('summary, covered_until').eq('user_id', userId).maybeSingle();
  const coveredUntil = (sum as { covered_until: number } | null)?.covered_until ?? 0;
  // The newest messages stay in the window; find the oldest id still in it.
  const { data: windowRows } = await admin
    .from('coach_messages')
    .select('id')
    .eq('user_id', userId)
    .order('id', { ascending: false })
    .limit(HISTORY_MESSAGES);
  const ids = ((windowRows ?? []) as { id: number }[]).map((r) => r.id);
  if (ids.length < HISTORY_MESSAGES) return;
  const windowStart = Math.min(...ids);
  const { data: old } = await admin
    .from('coach_messages')
    .select('id, role, content')
    .eq('user_id', userId)
    .gt('id', coveredUntil)
    .lt('id', windowStart)
    .order('id')
    .limit(60);
  const rows = (old ?? []) as { id: number; role: string; content: string }[];
  if (rows.length < SUMMARY_BATCH) return;
  const transcript = rows.map((r) => `${r.role === 'user' ? 'User' : 'Peter'}: ${r.content.slice(0, 600)}`).join('\n');
  const prev = (sum as { summary: string } | null)?.summary ?? '';
  const res = await geminiFetch(
    `${encodeURIComponent(model)}:generateContent`,
    {
      systemInstruction: { parts: [{ text: SUMMARY_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: `Existing summary:\n${prev || '(none)'}\n\nNew messages:\n${transcript}` }] }],
      generationConfig: { maxOutputTokens: 400 },
    },
    apiKey,
  );
  const result = await res.json();
  logUsage('summary', model, { prompt: result?.usageMetadata?.promptTokenCount ?? 0, output: result?.usageMetadata?.candidatesTokenCount ?? 0 });
  const text = visibleText(result?.candidates?.[0]?.content?.parts ?? []).trim();
  if (!text) return;
  await admin
    .from('coach_summaries')
    .upsert({ user_id: userId, summary: text.slice(0, 4000), covered_until: rows[rows.length - 1].id, updated_at: new Date().toISOString() });
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
// Memory and the daily tip
// ---------------------------------------------------------------------------

const ADULT_AGE = 18;

/** Age from the profile (null if there's no profile yet). */
async function userAge(db: SupabaseClient, today: string): Promise<number | null> {
  const { data } = await db.from('profiles').select('birth_year').maybeSingle();
  const year = Number((data as { birth_year?: number } | null)?.birth_year);
  return Number.isFinite(year) && year > 1900 ? Number(today.slice(0, 4)) - year : null;
}

/** The user tapped Remember on a memory card: save the fact (at most MAX_MEMORIES). */
async function rememberFact(admin: SupabaseClient, userId: string, body: Record<string, unknown>, lang: Lang) {
  const ref = await findCard(admin, userId, body.messageId, body.cardId);
  if (!ref || ref.card.kind !== 'memory') return json({ error: 'not_found', message: 'Card not found.' }, 404);
  if (ref.card.status === 'confirmed') return json({ ok: true, card: ref.card });
  const fact = ref.card.payload.fact;
  const { count } = await admin.from('coach_memory').select('id', { count: 'exact', head: true }).eq('user_id', userId);
  if ((count ?? 0) >= MAX_MEMORIES) return json({ error: 'memory_full', message: fill(MEMORY_FULL_MESSAGES[lang], { max: MAX_MEMORIES }) }, 409);
  const { error } = await admin.from('coach_memory').insert({ user_id: userId, fact });
  // 23505 = already remembered (same fact): that's fine.
  if (error && error.code !== '23505') throw error;
  const card = { ...ref.card, status: 'confirmed', result: `Remembered: ${fact}` } as Card;
  await saveCard(admin, userId, body.messageId as number, ref, card);
  return json({ ok: true, card });
}

/**
 * At most one short tip a day for the Today screen, based on the user's data. Free (doesn't use
 * chat messages). Returns { tip: null } when there's nothing to say, the coach isn't set up, the
 * user is under 18, or they recently wrote something that needed a caring reply.
 */
async function dailyTip(admin: SupabaseClient, db: SupabaseClient, userId: string, body: Record<string, unknown>, lang: Lang) {
  const apiKey = Deno.env.get('GEMINI_COACH_API_KEY');
  if (!apiKey) return json({ tip: null });
  const now = localParts(zoneOf(body.timeZone));
  const age = await userAge(db, now.day);
  if (age === null || age < ADULT_AGE) return json({ tip: null });

  const { data: existing } = await admin.from('coach_tips').select('tip').eq('user_id', userId).eq('day', now.day).maybeSingle();
  if (existing) return json({ tip: (existing as { tip: string | null }).tip });

  const store = async (tip: string | null) => {
    await admin.from('coach_tips').upsert({ user_id: userId, day: now.day, tip }, { onConflict: 'user_id,day', ignoreDuplicates: true });
    const { data } = await admin.from('coach_tips').select('tip').eq('user_id', userId).eq('day', now.day).maybeSingle();
    return json({ tip: (data as { tip: string | null } | null)?.tip ?? tip });
  };

  const loaded = await loadContext(db, now.day);
  if (!loaded) return json({ tip: null });
  const week = await loadWeek(db, now.day, loaded.ctx);
  if (week.days_logged === 0 && week.days.every((d) => d.glasses === 0)) return store(null);

  // Someone who recently told Peter they're struggling gets no nutrition tips.
  const { data: recent } = await admin
    .from('coach_messages')
    .select('content')
    .eq('user_id', userId)
    .eq('role', 'user')
    .gte('created_at', new Date(Date.now() - 3 * 86_400_000).toISOString())
    .order('id', { ascending: false })
    .limit(20);
  if (((recent ?? []) as { content: string }[]).some((m) => needsCare(m.content))) return store(null);

  const weekText = week.days.map((d) => `- ${d.day}: ${d.meals ? `${d.calories} kcal, ${d.protein_g} g protein, ${d.meals} meals` : 'nothing logged'}, ${d.glasses} glasses of water`).join('\n');
  const prompt = fill(TIP_PROMPT, {
    context: formatContext(loaded.ctx),
    week: weekText,
    language: lang === 'bn' ? 'Bangla (বাংলা)' : 'English',
    calorie_floor: CALORIE_FLOOR[loaded.ctx.sex],
  });
  const model = Deno.env.get('GEMINI_COACH_MODEL') || DEFAULT_MODEL;
  let text = '';
  try {
    const res = await geminiFetch(`${encodeURIComponent(model)}:generateContent`, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 200 } }, apiKey);
    const result = await res.json();
    logUsage('tip', model, { prompt: result?.usageMetadata?.promptTokenCount ?? 0, output: result?.usageMetadata?.candidatesTokenCount ?? 0 });
    text = visibleText(result?.candidates?.[0]?.content?.parts ?? [])
      .replace(/\*\*|__|^["“]|["”]$/g, '')
      .trim();
  } catch (e) {
    // Gemini busy or failing: no tip now, and nothing stored, so it can try again later today.
    console.warn('Daily tip failed', e instanceof CoachError ? e.kind : e);
    return json({ tip: null, retry: true });
  }
  if (!isKindTip(text)) {
    console.warn('Daily tip discarded by the kindness check');
    return store(null);
  }
  return store(text);
}

// ---------------------------------------------------------------------------

/** A meal photo the app already analysed with analyze-meal (the scanner's own key and limit). */
function readAttachment(raw: unknown, userId: string): { photo_path: string; items: ItemArg[] } | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const path = typeof a.photo_path === 'string' && a.photo_path.startsWith(`${userId}/`) && a.photo_path.length < 300 && !a.photo_path.includes('..') ? a.photo_path : null;
  const items = checkItems(a.items);
  return path && items.ok ? { photo_path: path, items: items.items } : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed', message: 'Method not allowed' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'not_logged_in', message: 'Please log in again.' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, keyFrom('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return json({ error: 'not_logged_in', message: 'Please log in again.' }, 401);
  const userId = auth.user.id;
  // Reads run as the user, so Row Level Security protects them.
  const db = createClient(url, keyFrom('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request', message: 'Invalid request.' }, 400);
  }
  const lang: Lang = body.lang === 'bn' ? 'bn' : 'en';
  try {
    if (body.mode === 'resolve') return await resolveCard(admin, userId, body);
    if (body.mode === 'places') return await nearbyPlaces(admin, userId, body);
    if (body.mode === 'remember') return await rememberFact(admin, userId, body, lang);
    if (body.mode === 'tip') return await dailyTip(admin, db, userId, body, lang);
  } catch (e) {
    console.error(`coach-chat ${String(body.mode)} failed`, e instanceof Error ? e.message : 'error');
    return json({ error: 'server_error', message: 'Something went wrong. Please try again.' }, 500);
  }

  const errors = ERROR_MESSAGES[lang];
  const attachment = readAttachment(body.attachment, userId);
  let message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : '';
  if (!message && attachment) message = lang === 'bn' ? 'এই খাবারটা কেমন?' : 'What do you think of this meal?';
  if (!message) return json({ error: 'bad_request', message: 'Please type a message.' }, 400);

  const apiKey = Deno.env.get('GEMINI_COACH_API_KEY');
  if (!apiKey) {
    console.error('GEMINI_COACH_API_KEY is not set');
    return json({ error: 'not_configured', message: errors.notSetUp }, 503);
  }
  const model = Deno.env.get('GEMINI_COACH_MODEL') || DEFAULT_MODEL;
  const tz = zoneOf(body.timeZone);
  const now = localParts(tz);

  // The Gemini API terms require users to be 18 or older.
  const age = await userAge(db, now.day);
  if (age !== null && age < ADULT_AGE) return json({ error: 'age', message: AGE_MESSAGES[lang] }, 403);

  // Free limit (premium is set only by the server in app_metadata).
  const premium = (auth.user.app_metadata as Record<string, unknown> | undefined)?.plan === 'premium';
  const limit = intEnv('FREE_DAILY_COACH_MESSAGES', 20);
  let remaining: number | null = null;
  if (!premium) {
    const { data: used, error: usageError } = await admin.rpc('consume_coach_message', { p_user: userId, p_day: now.day, p_limit: limit });
    if (usageError) {
      console.error('consume_coach_message failed (has the coach migration been run?)', usageError);
      return json({ error: 'server_error', message: errors.failed }, 500);
    }
    if (used === null) return json({ error: 'daily_limit', message: fill(LIMIT_MESSAGES[lang], { limit }), limit }, 429);
    remaining = Math.max(0, limit - (used as number));
  }
  const refund = async () => {
    if (!premium) await admin.rpc('refund_coach_message', { p_user: userId, p_day: now.day });
  };

  // An attached photo (already analysed in the app) becomes a "scan" card on the user's message.
  let attachmentRecord: ToolCallRecord | null = null;
  if (attachment) {
    const items: CardItem[] = attachment.items.map((i) => ({ ...i, source: 'ai', food_id: null, per100: null, serving: null }));
    const totals = sumItems(items);
    attachmentRecord = {
      name: 'photo',
      ok: true,
      summary: `Meal photo analysed by the scanner: ${items.map((i) => `${i.name} ${i.grams} g`).join(', ')} (~${totals.calories} kcal, ${totals.protein_g} g protein)`,
      card: { id: newCardId(), kind: 'scan', status: 'pending', payload: { photo_path: attachment.photo_path, items, totals } },
    };
  }

  // Save the user's message first, so it's kept even if the reply fails.
  const { data: savedUser, error: saveError } = await admin
    .from('coach_messages')
    .insert({ user_id: userId, role: 'user', content: message, tool_calls: attachmentRecord ? [attachmentRecord] : null })
    .select('id')
    .single();
  const userMessageId = (savedUser as { id: number } | null)?.id ?? null;
  if (saveError) {
    console.error('Saving coach message failed', saveError);
    await refund();
    return json({ error: 'server_error', message: errors.failed }, 500);
  }

  const [loaded, historyRes, summaryRes] = await Promise.all([
    loadContext(db, now.day),
    admin.from('coach_messages').select('id, role, content, tool_calls').eq('user_id', userId).order('id', { ascending: false }).limit(HISTORY_MESSAGES),
    admin.from('coach_summaries').select('summary').eq('user_id', userId).maybeSingle(),
  ]);
  if (!loaded) {
    await refund();
    return json({ error: 'no_profile', message: 'Please finish setting up your profile first.' }, 400);
  }
  const { ctx, countryCode } = loaded;
  const history = ((historyRes.data ?? []) as StoredMessage[]).reverse();
  const summary = (summaryRes.data as { summary: string } | null)?.summary ?? '';
  const care = needsCare(message);

  let system = fill(COACH_PROMPT, {
    context: formatContext(ctx),
    language: lang === 'bn' ? 'Bangla (বাংলা)' : 'English',
    calorie_floor: CALORIE_FLOOR[ctx.sex],
    calorie_target: ctx.targets ? Math.round(ctx.targets.calories) : CALORIE_FLOOR[ctx.sex],
    today: now.day,
    weekday: now.weekday,
    time: now.time,
  });
  if (summary) system += `\n\n## Earlier conversations (summary)\n${summary}`;
  if (care) system += `\n\n${CARE_MODE_NOTE}`;

  const contents: Content[] = toContents(history);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      let reply = '';
      const records: ToolCallRecord[] = [];
      const total: Usage = { prompt: 0, output: 0 };
      const startedAt = Date.now();
      let rounds = 0;
      const finish = async () => {
        const { data: saved } = await admin
          .from('coach_messages')
          .insert({ user_id: userId, role: 'assistant', content: (reply.trim() || '…').slice(0, 8000), tool_calls: records.length ? records : null })
          .select('id')
          .single();
        send({ type: 'done', remaining, messageId: (saved as { id: number } | null)?.id ?? null, userMessageId, ...(attachmentRecord?.card ? { attachmentCard: attachmentRecord.card } : {}) });
      };
      try {
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
          const lastRound = round === MAX_TOOL_ROUNDS;
          const result = await streamTurn(
            model,
            apiKey,
            {
              systemInstruction: { parts: [{ text: system }] },
              contents,
              tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
              // In care mode, and after too many tool rounds, Peter only talks.
              toolConfig: { functionCallingConfig: { mode: care || lastRound ? 'NONE' : 'AUTO' } },
              generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
            },
            (text) => {
              reply += text;
              send({ type: 'text', text });
            },
          );
          rounds++;
          total.prompt += result.usage.prompt;
          total.output += result.usage.output;
          if (result.blocked) {
            if (!reply) {
              reply = errors.failed;
              send({ type: 'text', text: reply });
            }
            break;
          }
          const calls = result.parts.filter((p) => p.functionCall);
          if (!calls.length) break;

          // Send the model's turn back exactly as received (thought signatures included), then the results.
          contents.push({ role: 'model', parts: result.parts });
          const responses: Part[] = [];
          for (const p of calls) {
            const fc = p.functionCall!;
            const checked = checkToolArgs(fc.name, fc.args);
            let outcome: ToolOutcome;
            if (!checked.ok) outcome = { ok: false, response: { error: checked.error }, detail: `Invalid ${fc.name}` };
            else {
              try {
                outcome = await runTool(db, checked.value, ctx, countryCode, now.day);
              } catch (e) {
                console.warn(`Tool ${fc.name} failed`, e);
                outcome = { ok: false, response: { error: 'The tool failed. Apologise briefly and suggest doing it in the app.' }, detail: `${fc.name} failed` };
              }
            }
            records.push({ name: fc.name, ok: outcome.ok, summary: outcome.detail, ...(outcome.card ? { card: outcome.card } : {}) });
            if (outcome.card) send({ type: 'card', card: outcome.card });
            responses.push({ functionResponse: { name: fc.name, response: { ok: outcome.ok, ...outcome.response }, ...(fc.id ? { id: fc.id } : {}) } });
          }
          contents.push({ role: 'user', parts: responses });
          if (reply && !reply.endsWith('\n')) {
            reply += '\n\n';
            send({ type: 'text', text: '\n\n' });
          }
        }
        reply = reply.trim();
        logUsage('reply', model, total, { rounds, tools: records.map((r) => r.name), care, ms: Date.now() - startedAt });
        if (!reply && !records.length) throw new CoachError('failed');
        await finish();
        // Keep the running summary up to date after replying (doesn't delay the reply).
        const work = updateSummary(admin, userId, model, apiKey).catch((e) => console.warn('Summary update failed', e));
        // deno-lint-ignore no-explicit-any
        (globalThis as any).EdgeRuntime?.waitUntil?.(work);
      } catch (e) {
        const kind = e instanceof CoachError ? e.kind : 'failed';
        if (!(e instanceof CoachError)) console.error('coach-chat failed', e);
        if (reply.trim() || records.length) await finish(); // part of a reply got through: keep it
        else {
          await refund();
          send({ type: 'error', code: kind, message: errors[kind] });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { ...corsHeaders, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' },
  });
});
