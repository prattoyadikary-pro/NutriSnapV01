# Meal photo scanning with Google Gemini

The Scan tab sends a (shrunk) meal photo to a Supabase Edge Function called `analyze-meal`.
That function holds your Gemini API key and asks Gemini to list the foods with portion,
calories, protein, carbs, fat and fibre. The key is **never** in the app.

Do [supabase-setup.md](supabase-setup.md) steps 1–4 first. Scanning only works for logged-in users.

## 1. Get a free Gemini API key

1. Go to https://aistudio.google.com/apikey and sign in with a Google account.
2. Click **Create API key**. (If asked, let it create a default project.)
3. Copy the key. Treat it like a password.

New keys can take about a minute to start working.

## 2. Store the key in Supabase (not in the app)

Supabase dashboard → **Edge Functions** → **Secrets** → **Add new secret**:

| Name | Value |
| --- | --- |
| `GEMINI_API_KEY` | the key from step 1 |

Save.

> ⚠️ Do **not** put the Gemini key in `.env`. Everything in `.env` that starts with
> `EXPO_PUBLIC_` is built into the app, where anyone could copy it and use up your quota.

Optional: add a `GEMINI_MODEL` secret to choose a different model. The default is
`gemini-3.5-flash-lite` (fast, cheap, available on the free tier). Google renames and retires
models often. If scanning stops working with a "model not found" error in the function logs, set
`GEMINI_MODEL` to a current Flash model from https://aistudio.google.com/docs/models. You don't
need to change any code.

## 3. Deploy the function

1. **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name it exactly: `analyze-meal`
3. Replace the example code with the whole contents of
   `supabase/functions/analyze-meal/index.ts`, then click **Deploy function**.
4. Open the function's **Details/Settings** and turn **off** "Verify JWT" / "Enforce JWT
   verification", just like `delete-account`. The function checks that the caller is a
   logged-in user itself.

## 4. Test

Open the app → **Scan** → **Take photo** (or **Choose from photos**). After a few seconds you
should see the foods, an estimated total, portion buttons (½× 1× 1½× 2×) and **Add to today**.
Saved meals appear on the Today tab and count towards your targets.

If something goes wrong, check **Edge Functions → analyze-meal → Logs**.

## Things to know about the free tier

- **Privacy:** on the free tier, Google says content you send "is used to improve our
  products", so your users' meal photos may be seen and used by Google. The paid tier doesn't do
  this. The Scan screen tells users their photo is sent to Google Gemini. Before launch, mention
  it in your privacy policy, or switch the Google project to paid billing.
- **Limits:** free tier limits are per Google project and reset at midnight Pacific time. Check
  yours at https://aistudio.google.com/rate-limit. When the limit is hit, the app shows
  "We've hit today's free scanning limit."
- **No per-user limit yet:** any logged-in user can scan as often as they like until the shared
  free limit runs out. A per-user daily cap (stored in Supabase) is a good idea before launch.
- **Estimates:** AI portion and calorie estimates can be off, especially for oil, sauces and
  mixed dishes. The app cross-checks calories against the macros and lets users adjust
  portions before saving.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Sorry, we couldn't analyse that photo" | Check the function logs. A common cause is that `GEMINI_API_KEY` is missing ("Scanning is not set up yet") or the model name is no longer valid (set `GEMINI_MODEL`). |
| "Please log in again to scan meals" | JWT verification is still on (step 3.4), or the session expired: log out and in. |
| "We've hit today's free scanning limit" | The free daily quota is used up. Wait until it resets, or enable billing. |
| 401 right after creating the key | New keys take about a minute to activate. |
