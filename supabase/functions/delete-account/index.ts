// Supabase Edge Function: permanently deletes the user who calls it.
//
// The app calls this with the user's own login token. Deleting a user needs the
// project's *secret* key, which is only available here on the server, never in the app.
//
// Deploy: Supabase dashboard → Edge Functions → Deploy a new function → Via Editor,
// name it "delete-account", paste this file, Deploy. See docs/supabase-setup.md.
import { createClient } from 'npm:@supabase/supabase-js@2';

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

const PHOTO_BUCKET = 'meal-photos';

// deno-lint-ignore no-explicit-any
async function deleteMealPhotos(admin: any, userId: string) {
  const bucket = admin.storage.from(PHOTO_BUCKET);
  // Remove in batches until the folder is empty (bounded, in case something goes wrong).
  for (let round = 0; round < 50; round++) {
    const { data: files, error } = await bucket.list(userId, { limit: 100 });
    if (error) {
      // e.g. the bucket hasn't been created yet: nothing to delete.
      console.warn('Listing meal photos failed', error);
      return;
    }
    const paths = (files ?? [])
      .filter((f: { id: string | null }) => f.id !== null) // skip sub-folder placeholders
      .map((f: { name: string }) => `${userId}/${f.name}`);
    if (paths.length === 0) return;
    const { error: removeError } = await bucket.remove(paths);
    if (removeError) {
      console.warn('Removing meal photos failed', removeError);
      return;
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Not logged in' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, getSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Check who is calling: only the logged-in user can delete themselves.
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json({ error: 'Not logged in' }, 401);

  // Remove the user's meal photos ('meal-photos/<user id>/…'). Their database rows
  // (profile, meals, weight logs, plans) are deleted automatically with the user.
  await deleteMealPhotos(admin, data.user.id);

  const { error: deleteError } = await admin.auth.admin.deleteUser(data.user.id);
  if (deleteError) {
    console.error('deleteUser failed', deleteError);
    return json({ error: 'Could not delete account' }, 500);
  }

  return json({ deleted: true });
});
