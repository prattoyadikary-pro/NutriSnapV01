// Supabase Edge Function: estimate the foods and nutrition in a meal photo with Google Gemini.
//
// The Gemini API key is stored as a Supabase secret (GEMINI_API_KEY), never in the app.
// Only logged-in NutriSnap users can call this function.
//
// Deploy: Supabase dashboard → Edge Functions → Deploy a new function → Via Editor,
// name it "analyze-meal", paste this file, Deploy. See docs/gemini-setup.md.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Override with a GEMINI_MODEL secret if Google renames or retires this model. */
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
/** ~4 MB of base64. The app sends ~150–400 KB. */
const MAX_IMAGE_BASE64_LENGTH = 4_000_000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const DIETS = new Set(['nonveg', 'vegetarian', 'vegan', 'halal']);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** New projects have SUPABASE_PUBLISHABLE_KEYS (JSON); older ones have SUPABASE_ANON_KEY. */
function getPublishableKey(): string {
  const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch {
      // fall through to the legacy key
    }
  }
  const legacy = Deno.env.get('SUPABASE_ANON_KEY');
  if (legacy) return legacy;
  throw new Error('No publishable key available to the function');
}

/** JSON Schema for Gemini's structured output. Kept flat on purpose. */
const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    isFood: { type: 'boolean', description: 'false if the photo does not show food or drink' },
    items: {
      type: 'array',
      maxItems: 15,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Common name of the food, using the local dish name if relevant' },
          portion: { type: 'string', description: 'Visible portion in everyday terms, e.g. "1 cup (~150 g)"' },
          grams: { type: 'number', minimum: 0 },
          calories: { type: 'number', minimum: 0 },
          protein_g: { type: 'number', minimum: 0 },
          carbs_g: { type: 'number', minimum: 0 },
          fat_g: { type: 'number', minimum: 0 },
          fibre_g: { type: 'number', minimum: 0 },
        },
        required: ['name', 'portion', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'],
      },
    },
    notes: { type: 'string', description: 'One short sentence on anything uncertain, e.g. hidden oil' },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  required: ['isFood', 'items', 'notes', 'confidence'],
};

function buildPrompt(country: string | undefined, diet: string | undefined): string {
  return [
    'You are a careful nutrition assistant. Look at this meal photo.',
    'List each distinct food or drink you can see (max 15). For each, estimate the visible portion in grams',
    'and its calories, protein, carbohydrate, fat and fibre for that portion, using standard nutrition data.',
    'Include cooking oil, ghee, butter or sauces you can reasonably infer.',
    country
      ? `The user lives in ${country}. Prefer local dish names and typical local recipes and portion sizes when the food looks local.`
      : '',
    diet && diet !== 'nonveg' ? `The user follows a ${diet} diet; if a food may not fit, mention it in notes.` : '',
    'Be realistic rather than optimistic. If the photo does not show food or drink, set isFood to false and return no items.',
    'Respond only with JSON matching the schema.',
  ]
    .filter(Boolean)
    .join(' ');
}

async function callGemini(apiKey: string, model: string, body: unknown) {
  return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // 1) Only logged-in users.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Not logged in' }, 401);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, getPublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'Not logged in' }, 401);

  // 2) Check the request.
  let payload: { image?: unknown; mimeType?: unknown; country?: unknown; diet?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  const image = typeof payload.image === 'string' ? payload.image : '';
  const mimeType = typeof payload.mimeType === 'string' && ALLOWED_MIME.has(payload.mimeType) ? payload.mimeType : '';
  if (!image || !mimeType) return json({ error: 'A JPEG, PNG, WebP or HEIC photo is required' }, 400);
  if (image.length > MAX_IMAGE_BASE64_LENGTH) return json({ error: 'Photo is too large' }, 413);
  const country = typeof payload.country === 'string' ? payload.country.slice(0, 60) : undefined;
  const diet = typeof payload.diet === 'string' && DIETS.has(payload.diet) ? payload.diet : undefined;

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    console.error('GEMINI_API_KEY secret is not set');
    return json({ error: 'Scanning is not set up yet' }, 500);
  }
  const model = Deno.env.get('GEMINI_MODEL') || DEFAULT_MODEL;

  // 3) Ask Gemini. The text goes after the image, as Google recommends.
  const contents = [
    { parts: [{ inline_data: { mime_type: mimeType, data: image } }, { text: buildPrompt(country, diet) }] },
  ];
  let res = await callGemini(apiKey, model, {
    contents,
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: RESPONSE_SCHEMA,
      temperature: 0.2,
      maxOutputTokens: 4096,
    },
  });
  // If this API version rejects the schema field, retry with plain JSON mode (the prompt still asks for JSON).
  if (res.status === 400) {
    console.warn('Gemini rejected the schema request, retrying without schema:', await res.text());
    res = await callGemini(apiKey, model, {
      contents: [
        {
          parts: [
            ...contents[0].parts,
            { text: `JSON schema to follow exactly: ${JSON.stringify(RESPONSE_SCHEMA)}` },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 4096 },
    });
  }

  if (res.status === 429) return json({ error: 'Rate limit reached' }, 429);
  if (!res.ok) {
    console.error('Gemini error', res.status, await res.text());
    return json({ error: 'Analysis failed' }, 502);
  }

  // 4) Pull the JSON text out of the first candidate.
  const result = await res.json();
  const textOut: string | undefined = result?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? '')
    .join('');
  if (!textOut) {
    console.error('Gemini returned no text', JSON.stringify(result).slice(0, 2000));
    return json({ error: 'Analysis failed' }, 502);
  }
  try {
    const cleaned = textOut.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
    return json(JSON.parse(cleaned));
  } catch {
    console.error('Gemini returned invalid JSON', textOut.slice(0, 2000));
    return json({ error: 'Analysis failed' }, 502);
  }
});
