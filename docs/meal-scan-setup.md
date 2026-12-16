# Meal photo scanning with Google Gemini (free tier)

How a scan works:

1. The app shrinks the photo and uploads it to the private `meal-photos` bucket, in the user's own
   folder (`<user id>/…`).
2. The app calls the Supabase Edge Function `analyze-meal` with only the photo's path.
3. The function checks the login, checks the path belongs to that user, and counts the scan
   (free users get **5 a day**).
4. It loads the photo and sends it to Google Gemini (`gemini-3.5-flash-lite`) with the user's country, so local
   dishes are recognised. For Bangladesh that includes bhat, dal, bhorta, bhaji, machher jhol,
   ilish, khichuri, biryani, roti, paratha, singara, fuchka and more.
5. Gemini replies with JSON only: each food's name, local name, grams, calories, protein, carbs,
   fat, fibre and a confidence from 0 to 1, plus a short note if the photo is unclear or not food.
6. The function validates that JSON. If it's wrong it asks once more, and if it's still wrong the
   user sees a friendly error, and the scan is given back.

The Gemini API key lives only in Supabase as a secret. It is **never** in the app or in `.env`.

Do [supabase-setup.md](supabase-setup.md) and [database-setup.md](database-setup.md) first.

All commands below are for **Windows PowerShell**, run inside the project folder:

```powershell
cd C:\Users\User\NutriSnap
```

## 1. Run the new migration

`supabase/migrations/20261217090000_scan_usage.sql` adds the per-user daily scan counter.

Supabase dashboard → **SQL Editor** → **New query** → paste the whole file → **Run**. You should
see "Success. No rows returned".

## 2. Get a free Gemini API key

1. Go to https://aistudio.google.com/apikey and sign in with a Google account.
2. Click **Create API key** (if asked, let it create a default project). No billing is needed for
   the free tier.
3. Copy the key (it starts with `AIza…`). Treat it like a password. New keys can take about a
   minute to start working.

## 3. Install and sign in to the Supabase CLI

You don't need to install anything globally: `npx` downloads the CLI the first time.

```powershell
npx supabase login
npx supabase link --project-ref sgsoeeapwlurermojzxs
```

`login` opens your browser to approve. `link` may ask for your database password: press Enter to
skip it (it isn't needed for secrets or functions).

## 4. Store the key as a Supabase secret

The exact command:

```powershell
npx supabase secrets set GEMINI_API_KEY=your-gemini-key-here
```

**Safer option** (keeps the key out of your PowerShell history): create the file
`supabase\.env.secrets` containing one line,

```
GEMINI_API_KEY=your-gemini-key-here
```

then run

```powershell
npx supabase secrets set --env-file supabase\.env.secrets
```

That file is ignored by git (`.env.*` in `.gitignore`). You can delete it afterwards.

Check it's there (only a hash of the value is shown):

```powershell
npx supabase secrets list
```

Optional secrets:

- `FREE_DAILY_SCANS` changes the daily limit per user (the code default is `5`; it is set to `10` live).
- `GEMINI_MODEL` picks a different model. Google renames and retires models often: if the logs
  say the model wasn't found, set this to a current Flash or Flash-Lite model from
  https://ai.google.dev/gemini-api/docs/models. No code change or redeploy is needed.

If you set an `ANTHROPIC_API_KEY` secret earlier, remove it:

```powershell
npx supabase secrets unset ANTHROPIC_API_KEY
```

## 5. Deploy the function

```powershell
npx supabase functions deploy analyze-meal --no-verify-jwt
```

This uploads all three files in `supabase\functions\analyze-meal\`. Docker is **not** needed: the
CLI bundles the function on Supabase's servers when Docker isn't running. `--no-verify-jwt` (also
set in `supabase\config.toml`) is required: the function checks the login itself.

Redeploy `delete-account` too, so deleting an account also deletes the user's meal photos:

```powershell
npx supabase functions deploy delete-account --no-verify-jwt
```

Run the deploy command again whenever you change the function's code.

## 5b. Food database matching

`analyze-meal` looks up each food in `public.foods` (`match_foods`). For that to work, run
`supabase/migrations/20261218090000_foods.sql` and then `supabase/seed/foods_seed.sql` in the SQL
Editor, and redeploy the function from the project folder:

```sh
cd NutriSnap
supabase functions deploy analyze-meal
```

If the foods table is missing, scans still work and keep Gemini's own numbers. Details:
[food-database.md](food-database.md).

## 6. Test

Open the app → **Scan** → **Take photo**. After a few seconds you should see the photo with an
"AI estimate" label, a card for each food (name, local name, grams, kcal, protein/carbs/fat),
and "N free scans left today". Foods found in the database say "Nutrition from our food
database". Foods Gemini is unsure about (confidence below 0.6) show a warning. Change an amount
with −/+, the slider or the quick picks, and the numbers and the total update straight away.
**Save to …** stores the meal in the `meals` and `meal_items` tables.

- A photo of something that isn't food shows Gemini's note instead.
- The 11th scan of the day shows "You've used your 10 free scans for today. They reset at midnight."
- In Supabase, the photo is in **Storage → meal-photos → your user id**, and **Table Editor →
  scan_usage** shows today's count.

## Things to know

- **Cost:** free. The free tier has per-project limits (requests per minute and per day) that
  reset at midnight Pacific time; see yours at https://aistudio.google.com/rate-limit. The
  5-scans-a-day limit per user helps the shared quota last. When it runs out, users see "Meal
  scanning is busy right now" and the scan isn't counted against them.
- **Privacy:** on the free tier, Google may use what you send (including meal photos) to improve
  its products, and people may review it. The Scan screen tells users their photo goes to Google
  Gemini. Before launch, mention this in your privacy policy, or turn on billing for the Google
  project (the paid tier doesn't use your data this way).
- **Day boundary:** the per-user limit resets at midnight in the phone's time zone (Asia/Dhaka if
  the phone doesn't say). Failed scans are given back.
- **Storage:** photos are stored privately (only the owner can read them). Removing a logged meal
  deletes its photo; deleting the account deletes all of them.
- **Estimates:** portion and calorie estimates can be off, especially for oil and mixed dishes.
  The app cross-checks calories against the macros and lets users adjust portions before saving.

## Troubleshooting

Logs: Supabase dashboard → **Edge Functions → analyze-meal → Logs**.

| Message in the app | Cause and fix |
| --- | --- |
| "Meal scanning isn't set up yet" | `GEMINI_API_KEY` is missing. Redo step 4, then try again (no redeploy needed). |
| "Meal scanning isn't set up correctly yet" | The key is wrong, or the model name is no longer valid. The logs say which: fix the key, or set `GEMINI_MODEL` (step 4). |
| "Please log in again to scan meals" | JWT verification is on (deploy with `--no-verify-jwt`), or the session expired: log out and in. |
| "Meal scanning is busy right now" | The free quota is used up or Gemini is overloaded. Wait a minute (or until the daily reset), or enable billing on the Google project. |
| "Sorry, we couldn't read that photo" | Gemini's answer failed validation twice, or it blocked the photo. Try a clearer photo; the logs show why. |
| "Sorry, we couldn't analyse that photo" right away | The upload failed: check that the `meal-photos` bucket and its policies exist (database-setup.md). |
| Deploy says "Cannot find project ref" | Run step 3's `link` command first. |
