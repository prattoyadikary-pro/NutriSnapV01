# Meal photo scanning with Claude

How a scan works:

1. The app shrinks the photo and uploads it to the private `meal-photos` bucket, in the user's own
   folder (`<user id>/…`).
2. The app calls the Supabase Edge Function `analyze-meal` with only the photo's path.
3. The function checks the login, checks the path belongs to that user, and counts the scan
   (free users get **5 a day**).
4. It loads the photo and sends it to Claude (`claude-opus-5-5`) with the user's country, so local
   dishes are recognised. For Bangladesh that includes bhat, dal, bhorta, bhaji, machher jhol,
   ilish, khichuri, biryani, roti, paratha, singara, fuchka and more.
5. Claude replies with JSON only: each food's name, local name, grams, calories, protein, carbs,
   fat, fibre and a confidence from 0 to 1, plus a short note if the photo is unclear or not food.
6. The function validates that JSON. If it's wrong it asks once more, and if it's still wrong the
   user sees a friendly error, and the scan is given back.

The Anthropic API key lives only in Supabase as a secret. It is **never** in the app or in `.env`.

Do [supabase-setup.md](supabase-setup.md) and [database-setup.md](database-setup.md) first.

All commands below are for **Windows PowerShell**, run inside the project folder:

```powershell
cd C:\Users\User\NutriSnap
```

## 1. Run the new migration

`supabase/migrations/20261217090000_scan_usage.sql` adds the per-user daily scan counter.

Supabase dashboard → **SQL Editor** → **New query** → paste the whole file → **Run**. You should
see "Success. No rows returned".

## 2. Get an Anthropic API key

1. Go to https://console.anthropic.com and sign in (this is a Claude Console account, separate
   from a claude.ai subscription).
2. **Billing**: add credits. The API is pay-as-you-go.
3. **API keys** → **Create key**, name it "NutriSnap Supabase", and copy it (`sk-ant-…`). You only
   see it once. Treat it like a password.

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
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-your-key-here
```

**Safer option** (keeps the key out of your PowerShell history): create the file
`supabase\.env.secrets` containing one line,

```
ANTHROPIC_API_KEY=sk-ant-your-key-here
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

Optional secret: `FREE_DAILY_SCANS` changes the daily limit (default `5`).

If you used Gemini before, remove its old secrets:

```powershell
npx supabase secrets unset GEMINI_API_KEY GEMINI_MODEL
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

## 6. Test

Open the app → **Scan** → take a photo of a meal. After a few seconds you should see each food
with its local name, an estimated total, portion buttons and "N free scans left today". Items
Claude is unsure about say "Not sure about this one: please check it".

- A photo of something that isn't food shows Claude's note instead.
- The 6th scan of the day shows "You've used your 5 free scans for today. They reset at midnight."
- In Supabase, the photo is in **Storage → meal-photos → your user id**, and **Table Editor →
  scan_usage** shows today's count.

## Things to know

- **Cost:** each scan costs about **$0.03–0.04** (Claude Opus 5.5 at $4 / $20 per million input /
  output tokens). With 5 free scans a day, one very active user costs at most about $0.20 a day.
  Set a monthly spend limit in the Console under **Limits**.
- **Refusal fallback is on:** if Claude's safety checks decline a photo, the API automatically
  retries it on a fallback model (`fallbacks: "default"`), so users rarely see a refusal.
- **Day boundary:** the limit resets at midnight in the phone's time zone (Asia/Dhaka if the
  phone doesn't say). Failed scans are given back.
- **Privacy:** photos are stored privately (only the owner can read them) and sent to Anthropic
  for analysis. Mention this in your privacy policy. Removing a logged meal deletes its photo;
  deleting the account deletes all of them.
- **Estimates:** portion and calorie estimates can be off, especially for oil and mixed dishes.
  The app cross-checks calories against the macros and lets users adjust portions before saving.

## Troubleshooting

Logs: Supabase dashboard → **Edge Functions → analyze-meal → Logs**.

| Message in the app | Cause and fix |
| --- | --- |
| "Meal scanning isn't set up yet" | `ANTHROPIC_API_KEY` is missing or wrong. Redo step 4, then try again (no redeploy needed). |
| "Please log in again to scan meals" | JWT verification is on (deploy with `--no-verify-jwt`), or the session expired: log out and in. |
| "Meal scanning is busy right now" | Anthropic rate limit or overload. Wait a minute; if it keeps happening, raise your rate limits in the Console. |
| "Sorry, we couldn't read that photo" | Claude's answer failed validation twice, or the API call failed. The logs show which: "credit balance is too low" means add credits under **Billing** in the Console. |
| "Sorry, we couldn't analyse that photo" right away | The upload failed: check that the `meal-photos` bucket and its policies exist (database-setup.md). |
| Deploy says "Cannot find project ref" | Run step 3's `link` command first. |
