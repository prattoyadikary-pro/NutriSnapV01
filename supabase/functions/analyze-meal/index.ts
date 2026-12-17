// Supabase Edge Function "analyze-meal": estimates the foods and nutrition in a meal photo
// with Google Gemini (free tier works).
//
// Flow: the app uploads the photo to the private "meal-photos" bucket
// ('<user id>/<file>.jpg') and calls this function with { photoPath, timeZone }.
// We check the login, count the scan against the user's daily allowance, load the photo,
// ask Gemini for strict JSON, validate it (retrying once), match the items against the food
// database (public.match_foods) and return them.
//
// Secrets (Supabase → Edge Functions → Secrets, or `npx supabase secrets set ...`):
//   GEMINI_API_KEY      required: Google AI Studio API key. Never put it in the app.
//   GEMINI2_API_KEY     optional: backup key, used when GEMINI_API_KEY is used up (quota / rate limit)
//   GEMINI_MODEL        optional: model name, if Google renames/retires the default
//   GEMINI_FALLBACK_MODEL optional: model tried when the main one is overloaded (default gemini-3.1-flash-lite)
//   FREE_DAILY_SCANS    optional: scans per user per day (default 5)
//
// Deploy: npx supabase functions deploy analyze-meal --no-verify-jwt
// (this function checks the login itself). See docs/meal-scan-setup.md.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';

import { buildUserText, RESPONSE_SCHEMA, SYSTEM_PROMPT } from './prompt.ts';
import { applyMatches, type FoodMatchRow, type ResultItem } from './match.ts';
import { parseModelText, validateAnalysis, type AnalyzedItem, type MealAnalysisResult } from './validate.ts';
import { fallbackModel, isBusy, sendWithBackupKey } from '../_shared/geminiKey.ts';

/** Fast, cheap and on the free tier. Override with the GEMINI_MODEL secret. */
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const BUCKET = 'meal-photos';
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const DEFAULT_TIME_ZONE = 'Asia/Dhaka';
const MEDIA_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
type MediaType = (typeof MEDIA_TYPES)[keyof typeof MEDIA_TYPES];

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function fail(status: number, error: string, message: string, extra: Record<string, unknown> = {}) {
  return json({ error, message, ...extra }, status);
}

/** New projects have SUPABASE_SECRET_KEYS (JSON); older ones have SUPABASE_SERVICE_ROLE_KEY. */
function getSecretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch {
      // fall through to the legacy key
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new Error('No secret key available to the function');
}

/** Today's date (YYYY-MM-DD) in the user's time zone, so the allowance resets at their midnight. */
function localDate(timeZone: unknown): string {
  const format = (tz: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(),
    );
  if (typeof timeZone === 'string' && timeZone.length <= 64) {
    try {
      return format(timeZone);
    } catch {
      // invalid time zone: use the default
    }
  }
  return format(DEFAULT_TIME_ZONE);
}

function countryName(code: string | null): string {
  if (!code) return 'Bangladesh';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function dailyLimit(): number {
  const n = Number(Deno.env.get('FREE_DAILY_SCANS') ?? '5');
  return Number.isInteger(n) && n > 0 ? n : 5;
}

class AnalysisError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const UNREADABLE = "Sorry, we couldn't read that photo. Please try again with a clearer picture.";

type Attempt = { ok: true; value: MealAnalysisResult } | { ok: false; reason: string };

const BUSY = 'Meal scanning is busy right now. Please try again in a minute.';

async function callGemini(apiKey: string, model: string, body: unknown): Promise<Response> {
  // Falls back to GEMINI2_API_KEY when this key is used up.
  const send = (m = model) =>
    sendWithBackupKey(apiKey, (key) =>
      fetch(`${GEMINI_URL}/${encodeURIComponent(m)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
      }),
    );
  let res = await send();
  // The free tier is often briefly overloaded: one quick second try.
  if (res.status === 500 || res.status === 503) {
    await new Promise((r) => setTimeout(r, 1500));
    res = await send();
  }
  // Still overloaded: try the backup model once.
  const backup = isBusy(res.status) ? fallbackModel(model) : null;
  if (backup) {
    console.warn(`Gemini ${model} busy (${res.status}); trying ${backup}.`);
    res = await send(backup);
  }
  return res;
}

/** One request to Gemini. Returns the validated analysis, or the reason it was unusable. */
async function askGemini(
  apiKey: string,
  model: string,
  image: { data: string; mediaType: MediaType },
  userText: string,
): Promise<Attempt> {
  const contents = [
    {
      role: 'user',
      // Image first, then the text, as Google recommends.
      parts: [{ inline_data: { mime_type: image.mediaType, data: image.data } }, { text: userText }],
    },
  ];
  const request = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: RESPONSE_SCHEMA,
      maxOutputTokens: 8192,
    },
  };

  let res = await callGemini(apiKey, model, request);
  // If this model rejects the schema field, fall back to plain JSON mode: the prompt
  // still describes the format and validateAnalysis still checks it.
  if (res.status === 400) {
    const detail = await res.text();
    if (/API_KEY_INVALID|API key not valid/i.test(detail)) {
      console.error('Gemini key problem (check GEMINI_API_KEY):', detail.slice(0, 500));
      throw new AnalysisError(503, 'not_configured', "Meal scanning isn't set up correctly yet. Please try again later.");
    }
    console.warn('Gemini rejected the schema request, retrying without schema:', detail.slice(0, 500));
    res = await callGemini(apiKey, model, {
      ...request,
      contents: [
        {
          role: 'user',
          parts: [...contents[0].parts, { text: `JSON schema to follow exactly: ${JSON.stringify(RESPONSE_SCHEMA)}` }],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192 },
    });
  }

  if (res.status === 429) {
    console.warn('Gemini quota or rate limit reached:', (await res.text()).slice(0, 500));
    throw new AnalysisError(503, 'busy', BUSY);
  }
  if (res.status === 401 || res.status === 403) {
    console.error('Gemini key problem (check GEMINI_API_KEY):', (await res.text()).slice(0, 500));
    throw new AnalysisError(503, 'not_configured', "Meal scanning isn't set up correctly yet. Please try again later.");
  }
  if (res.status === 404) {
    console.error(`Gemini model "${model}" not found: set the GEMINI_MODEL secret to a current model.`);
    throw new AnalysisError(503, 'not_configured', "Meal scanning isn't set up correctly yet. Please try again later.");
  }
  if (res.status === 500 || res.status === 503) throw new AnalysisError(503, 'busy', BUSY);
  if (!res.ok) {
    console.error('Gemini error', res.status, (await res.text()).slice(0, 1000));
    throw new AnalysisError(502, 'api_error', UNREADABLE);
  }

  const result = await res.json();
  if (result?.promptFeedback?.blockReason) {
    console.warn('Gemini blocked the request:', result.promptFeedback.blockReason);
    throw new AnalysisError(422, 'refused', UNREADABLE);
  }
  const candidate = result?.candidates?.[0];
  const finish: string | undefined = candidate?.finishReason;
  if (finish && ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY'].includes(finish)) {
    console.warn('Gemini stopped for safety:', finish);
    throw new AnalysisError(422, 'refused', UNREADABLE);
  }
  if (finish === 'MAX_TOKENS') return { ok: false, reason: 'the answer was cut off' };

  const text: string = (candidate?.content?.parts ?? [])
    .filter((p: { text?: string; thought?: boolean }) => typeof p.text === 'string' && !p.thought)
    .map((p: { text: string }) => p.text)
    .join('');
  if (!text.trim()) return { ok: false, reason: 'the answer was empty' };

  let parsed: unknown;
  try {
    parsed = parseModelText(text);
  } catch {
    return { ok: false, reason: 'the answer was not valid JSON' };
  }
  return validateAnalysis(parsed);
}

/** Ask Gemini, and if the answer is unusable, ask once more. */
async function analyse(image: { data: string; mediaType: MediaType }, ctx: Parameters<typeof buildUserText>[0]) {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new AnalysisError(503, 'not_configured', "Meal scanning isn't set up yet. Please try again later.");
  const model = Deno.env.get('GEMINI_MODEL') || DEFAULT_MODEL;

  try {
    const first = await askGemini(apiKey, model, image, buildUserText(ctx));
    if (first.ok) return first.value;
    console.warn('Unusable analysis, retrying:', first.reason);
    const second = await askGemini(apiKey, model, image, buildUserText({ ...ctx, retryReason: first.reason }));
    if (second.ok) return second.value;
    console.error('Unusable analysis after retry:', second.reason);
    throw new AnalysisError(502, 'invalid_response', UNREADABLE);
  } catch (e) {
    if (e instanceof AnalysisError) throw e;
    console.error('Analysis failed:', e);
    throw new AnalysisError(502, 'api_error', UNREADABLE);
  }
}

/** Check each item against the food database. Never fails the scan: without matches we keep the AI's values. */
async function matchWithDatabase(admin: SupabaseClient, items: AnalyzedItem[], countryCode: string | null): Promise<ResultItem[]> {
  if (items.length === 0) return [];
  const { data, error } = await admin.rpc('match_foods', {
    p_items: items.map((i) => ({ name: i.name, local_name: i.local_name })),
    p_country: countryCode,
  });
  if (error) {
    console.warn('match_foods failed (has the foods migration been run?)', error.message);
    return applyMatches(items, []);
  }
  return applyMatches(items, data as FoodMatchRow[]);
}

async function loadPhoto(admin: SupabaseClient, path: string, mediaType: MediaType) {
  const { data, error } = await admin.storage.from(BUCKET).download(path);
  if (error || !data) throw new AnalysisError(404, 'photo_not_found', 'We couldn\'t find that photo. Please take it again.');
  if (data.size > MAX_PHOTO_BYTES) throw new AnalysisError(413, 'photo_too_large', 'That photo is too large. Please try another.');
  return { data: encodeBase64(new Uint8Array(await data.arrayBuffer())), mediaType };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Method not allowed');

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return fail(401, 'not_logged_in', 'Please log in again to scan meals.');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, getSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Who is calling?
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return fail(401, 'not_logged_in', 'Please log in again to scan meals.');
  const userId = auth.user.id;

  // 2. Which photo? It must be in the caller's own folder.
  let body: { photoPath?: unknown; timeZone?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, 'bad_request', 'Invalid request.');
  }
  const photoPath = typeof body.photoPath === 'string' ? body.photoPath : '';
  const match = photoPath.match(/^([0-9a-f-]{36})\/[\w.-]{1,100}\.(jpg|jpeg|png|webp)$/i);
  if (!match || match[1] !== userId || photoPath.includes('..')) {
    return fail(403, 'forbidden_path', 'That photo is not yours.');
  }
  const mediaType = MEDIA_TYPES[match[2].toLowerCase() as keyof typeof MEDIA_TYPES];

  // 3. Count the scan against today's allowance.
  const limit = dailyLimit();
  const day = localDate(body.timeZone);
  const { data: used, error: countError } = await admin.rpc('consume_scan', {
    p_user: userId,
    p_day: day,
    p_limit: limit,
  });
  if (countError) {
    console.error('consume_scan failed (has the scan_usage migration been run?)', countError);
    return fail(500, 'server_error', 'Something went wrong. Please try again.');
  }
  if (used === null) {
    return fail(
      429,
      'daily_limit',
      `You've used your ${limit} free scans for today. They reset at midnight.`,
      { limit, scans_left: 0 },
    );
  }

  try {
    // 4. Load the photo and the user's country / diet.
    const image = await loadPhoto(admin, photoPath, mediaType);
    const { data: profile } = await admin
      .from('profiles')
      .select('country_code, diet')
      .eq('id', userId)
      .maybeSingle();
    const countryCode: string | null = profile?.country_code ?? 'BD';

    // 5. Ask Gemini (validated, one retry).
    const analysis = await analyse(image, {
      countryName: countryName(countryCode),
      countryCode,
      diet: profile?.diet ?? null,
    });

    // 6. Use database nutrition where we recognise the food (keeping the AI's grams).
    const items = await matchWithDatabase(admin, analysis.items, countryCode);

    return json({ items, note: analysis.note, scans_left: Math.max(limit - (used as number), 0), limit });
  } catch (e) {
    // The scan didn't produce a result: give it back.
    const { error: refundError } = await admin.rpc('refund_scan', { p_user: userId, p_day: day });
    if (refundError) console.error('refund_scan failed', refundError);
    if (e instanceof AnalysisError) return fail(e.status, e.code, e.message);
    console.error('Unexpected error', e);
    return fail(500, 'server_error', 'Something went wrong. Please try again.');
  }
});
