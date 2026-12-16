// Supabase Edge Function "coach-chat": Nuri, the AI nutrition and fitness coach (Google Gemini).
//
// POST { message: string, timeZone?: string, lang?: 'en' | 'bn' }
//   → checks the login and the free daily limit (FREE_DAILY_COACH_MESSAGES, default 20), saves the
//     message, loads the user's context (profile, targets, today's meals and water, weight trend,
//     meal plan, reminders) and the last 20 messages plus a running summary, then streams Nuri's reply
//     as Server-Sent Events:
//       data: {"type":"text","text":"…"}                         (repeated, as the words arrive)
//       data: {"type":"action","name":"log_water","ok":true,"detail":"…"}
//       data: {"type":"done","remaining":17}                     (remaining is null for unlimited)
//       data: {"type":"error","message":"…"}
//   At the limit it answers 429 JSON { error: 'daily_limit', message } (a friendly message to show).
//
// Secrets: GEMINI_COACH_API_KEY (required; separate from the photo-scan key on purpose),
//   GEMINI_COACH_MODEL (optional), FREE_DAILY_COACH_MESSAGES (optional).
// Users whose app_metadata.plan is "premium" (set only on the server) have no daily limit.
// The personality and rules are in prompt.ts. Deploy:
//   npx supabase functions deploy coach-chat --no-verify-jwt   (the function checks the login itself)
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import {
  applyReminderChange,
  CALORIE_FLOOR,
  checkToolArgs,
  describeReminders,
  formatContext,
  GLASS_ML,
  HISTORY_MESSAGES,
  mergeParts,
  needsCare,
  readSse,
  SUMMARY_BATCH,
  toContents,
  TOOL_DECLARATIONS,
  visibleText,
  type CoachContext,
  type Part,
  type StoredMessage,
  type ToolArgs,
} from './coach.ts';
import { CARE_MODE_NOTE, COACH_PROMPT, ERROR_MESSAGES, fill, LIMIT_MESSAGES, SUMMARY_PROMPT } from './prompt.ts';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_TIME_ZONE = 'Asia/Dhaka';
const MAX_MESSAGE_CHARS = 2000;
/** Tool rounds per reply (each round is one more Gemini call). */
const MAX_TOOL_ROUNDS = 4;
const MAX_OUTPUT_TOKENS = 1024;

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

async function loadContext(db: SupabaseClient, today: string): Promise<{ ctx: CoachContext; reminderSettings: unknown } | null> {
  const [profileRes, mealsRes, waterRes, weightsRes, planRes, remindersRes] = await Promise.all([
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
  };
  return { ctx, reminderSettings };
}

// ---------------------------------------------------------------------------
// Tools (run as the user: Row Level Security applies)
// ---------------------------------------------------------------------------

type ToolResult = { ok: boolean; response: Record<string, unknown>; detail: string };

async function runTool(db: SupabaseClient, call: ToolArgs, today: string, country: string): Promise<ToolResult> {
  switch (call.name) {
    case 'log_water': {
      const rpc = await db.rpc('add_water_glass', { p_date: today, p_delta: call.glasses });
      let total: number;
      if (!rpc.error) total = rpc.data as number;
      else {
        // add_water_glass not deployed yet: read and write the total.
        const { data } = await db.from('water_logs').select('glasses').eq('log_date', today).maybeSingle();
        total = Math.min(40, ((data as { glasses: number } | null)?.glasses ?? 0) + call.glasses);
        const { error } = await db.from('water_logs').upsert({ log_date: today, glasses: total, glass_ml: GLASS_ML }, { onConflict: 'user_id,log_date' });
        if (error) throw error;
      }
      return { ok: true, response: { added_glasses: call.glasses, total_glasses_today: total }, detail: `Logged ${call.glasses} glass${call.glasses === 1 ? '' : 'es'} of water (${total} today)` };
    }
    case 'log_meal': {
      const { error } = await db.rpc('log_meal', {
        p_meal: { meal_date: today, meal_type: call.meal_type, created_at: new Date().toISOString(), source: 'manual' },
        p_items: call.items.map((i) => ({ ...i, source: 'ai', confidence: null, food_id: null, ai_grams: i.grams })),
      });
      if (error) throw error;
      const kcal = call.items.reduce((s, i) => s + i.calories, 0);
      return {
        ok: true,
        response: { logged: call.items.map((i) => i.name), total_calories: kcal },
        detail: `Logged ${call.meal_type}: ${call.items.map((i) => i.name).join(', ')} (~${kcal} kcal)`,
      };
    }
    case 'log_weight': {
      const { error } = await db.from('weight_logs').upsert({ log_date: today, weight_kg: call.weight_kg }, { onConflict: 'user_id,log_date' });
      if (error) throw error;
      return { ok: true, response: { saved_kg: call.weight_kg, date: today }, detail: `Saved weight ${call.weight_kg} kg` };
    }
    case 'update_reminder': {
      const { data, error: readError } = await db.from('reminder_settings').select('settings').maybeSingle();
      if (readError) throw readError;
      const settings = applyReminderChange((data as { settings: unknown } | null)?.settings, call, new Date().toISOString());
      const { error } = await db.from('reminder_settings').upsert({ settings, updated_at: settings.updatedAt }, { onConflict: 'user_id' });
      if (error) throw error;
      return { ok: true, response: { updated: call.target, enabled: call.enabled, reminders_now: describeReminders(settings) }, detail: `${call.enabled ? 'Turned on' : 'Turned off'} ${call.target} reminder` };
    }
    case 'search_food': {
      const { data, error } = await db.rpc('search_foods', { q: call.query, p_country: country, p_limit: 5 });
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
    case 'get_history': {
      const from = shiftDay(today, -(call.days - 1));
      const [mealsRes, waterRes] = await Promise.all([
        db.from('meals').select('meal_date, total_calories, total_protein_g, total_fibre_g').gte('meal_date', from).lte('meal_date', today),
        db.from('water_logs').select('log_date, glasses').gte('log_date', from).lte('log_date', today),
      ]);
      if (mealsRes.error) throw mealsRes.error;
      const days = new Map<string, { day: string; meals: number; calories: number; protein_g: number; fibre_g: number; glasses: number }>();
      const get = (d: string) => days.get(d) ?? days.set(d, { day: d, meals: 0, calories: 0, protein_g: 0, fibre_g: 0, glasses: 0 }).get(d)!;
      for (const m of (mealsRes.data ?? []) as Record<string, number | string>[]) {
        const d = get(String(m.meal_date));
        d.meals++;
        d.calories += Math.round(Number(m.total_calories));
        d.protein_g += Math.round(Number(m.total_protein_g));
        d.fibre_g += Math.round(Number(m.total_fibre_g));
      }
      for (const w of (waterRes.data ?? []) as { log_date: string; glasses: number }[]) get(w.log_date).glasses = w.glasses;
      return { ok: true, response: { days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)) }, detail: `Checked the last ${call.days} days` };
    }
  }
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

async function geminiFetch(path: string, body: unknown, apiKey: string): Promise<Response> {
  const send = () =>
    fetch(`${GEMINI_URL}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
    });
  let res = await send();
  if (res.status === 500 || res.status === 503) {
    await new Promise((r) => setTimeout(r, 1200));
    res = await send();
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
async function streamTurn(
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
  onText: (t: string) => void,
): Promise<{ parts: Part[]; finishReason: string | null; blocked: boolean }> {
  const res = await geminiFetch(`${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, body, apiKey);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const parts: Part[] = [];
  let buffer = '';
  let finishReason: string | null = null;
  let blocked = false;
  const handle = (data: string) => {
    let chunk: { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } };
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.promptFeedback?.blockReason) blocked = true;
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
  return { parts, finishReason, blocked };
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
  const transcript = rows.map((r) => `${r.role === 'user' ? 'User' : 'Nuri'}: ${r.content.slice(0, 600)}`).join('\n');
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
  const text = visibleText(result?.candidates?.[0]?.content?.parts ?? []).trim();
  if (!text) return;
  await admin
    .from('coach_summaries')
    .upsert({ user_id: userId, summary: text.slice(0, 4000), covered_until: rows[rows.length - 1].id, updated_at: new Date().toISOString() });
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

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
  // Reads and actions run as the user, so Row Level Security protects them.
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
  const errors = ERROR_MESSAGES[lang];
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : '';
  if (!message) return json({ error: 'bad_request', message: 'Please type a message.' }, 400);

  const apiKey = Deno.env.get('GEMINI_COACH_API_KEY');
  if (!apiKey) {
    console.error('GEMINI_COACH_API_KEY is not set');
    return json({ error: 'not_configured', message: errors.notSetUp }, 503);
  }
  const model = Deno.env.get('GEMINI_COACH_MODEL') || DEFAULT_MODEL;
  const tz = zoneOf(body.timeZone);
  const now = localParts(tz);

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

  // Save the user's message first, so it's kept even if the reply fails.
  const { error: saveError } = await admin.from('coach_messages').insert({ user_id: userId, role: 'user', content: message });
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
  const { ctx } = loaded;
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
      const actions: { name: string; args: unknown; ok: boolean; summary: string }[] = [];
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
              // In care mode, and after too many tool rounds, Nuri only talks.
              toolConfig: { functionCallingConfig: { mode: care || lastRound ? 'NONE' : 'AUTO' } },
              generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
            },
            (text) => {
              reply += text;
              send({ type: 'text', text });
            },
          );
          if (result.blocked) {
            if (!reply) {
              const text = errors.failed;
              reply = text;
              send({ type: 'text', text });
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
            let outcome: { ok: boolean; response: Record<string, unknown>; detail: string };
            if (!checked.ok) outcome = { ok: false, response: { error: checked.error }, detail: `Couldn't ${fc.name.replace('_', ' ')}` };
            else {
              try {
                outcome = await runTool(db, checked.value, now.day, ctx.country);
              } catch (e) {
                console.warn(`Tool ${fc.name} failed`, e);
                outcome = { ok: false, response: { error: 'The action failed. Suggest doing it in the app.' }, detail: `Couldn't ${fc.name.replace('_', ' ')}` };
              }
            }
            actions.push({ name: fc.name, args: checked.ok ? checked.value : fc.args, ok: outcome.ok, summary: outcome.detail });
            send({ type: 'action', name: fc.name, ok: outcome.ok, detail: outcome.detail });
            responses.push({
              functionResponse: { name: fc.name, response: { ok: outcome.ok, ...outcome.response }, ...(fc.id ? { id: fc.id } : {}) },
            });
          }
          contents.push({ role: 'user', parts: responses });
          // Separate any text before and after actions.
          if (reply && !reply.endsWith('\n')) {
            reply += '\n\n';
            send({ type: 'text', text: '\n\n' });
          }
        }
        reply = reply.trim();
        if (!reply && !actions.length) throw new CoachError('failed');
        if (!reply) {
          reply = actions.map((a) => a.summary).join('. ');
          send({ type: 'text', text: reply });
        }
        await admin.from('coach_messages').insert({
          user_id: userId,
          role: 'assistant',
          content: reply.slice(0, 8000),
          tool_calls: actions.length ? actions : null,
        });
        send({ type: 'done', remaining, actions: actions.length });
        // Keep the running summary up to date after replying (doesn't delay the reply).
        const work = updateSummary(admin, userId, model, apiKey).catch((e) => console.warn('Summary update failed', e));
        // deno-lint-ignore no-explicit-any
        (globalThis as any).EdgeRuntime?.waitUntil?.(work);
      } catch (e) {
        const kind = e instanceof CoachError ? e.kind : 'failed';
        if (!(e instanceof CoachError)) console.error('coach-chat failed', e);
        if (reply.trim() || actions.length) {
          // Part of a reply got through: keep it.
          await admin.from('coach_messages').insert({ user_id: userId, role: 'assistant', content: (reply.trim() || '…').slice(0, 8000), tool_calls: actions.length ? actions : null });
          send({ type: 'done', remaining, actions: actions.length });
        } else {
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
