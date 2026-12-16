# NutriSnap database (Supabase)

The database is defined by the SQL files in `supabase/migrations/`, run in name order:

| File | What it creates |
| --- | --- |
| `20261216120000_core_tables.sql` | Tables `profiles`, `meals`, `meal_items`, `weight_logs`, `meal_plans`, with Row Level Security (RLS) |
| `20261216120100_meal_photos_storage.sql` | Private storage bucket `meal-photos` and its access rules |

Each file runs **once**. Running one again fails with "already exists"; that's expected and
harmless, because nothing is changed.

## How to run them (Supabase dashboard, easiest)

1. Open your project at https://supabase.com/dashboard → **SQL Editor** (left sidebar) → **+ New query**.
2. Open `supabase/migrations/20261216120000_core_tables.sql` in VS Code (or Notepad), select all,
   copy, paste into the editor, click **Run**. You should see "Success. No rows returned".
3. New query again, and do the same with `20261216120100_meal_photos_storage.sql`.
4. Check:
   - **Table Editor** shows the 5 tables, each with no "RLS disabled" warning.
   - **Storage** shows a `meal-photos` bucket marked *Private*.
   - **Authentication → Policies** lists 4 policies per table.

If Supabase asks "This query has destructive operations / creates RLS policies, run anyway?",
click **Run**. The files only create things; they don't delete data.

### Alternative: Supabase CLI

If you prefer the command line (needs Docker only for local development, not for this):

```
npx supabase login
npx supabase init            # once; answer "n" to the VS Code / Deno questions
npx supabase link --project-ref <your project id>
npx supabase db push
```

`<your project id>` is the part before `.supabase.co` in your Project URL. `db push` runs every
file in `supabase/migrations/` that hasn't been run yet and remembers which ones it has run. Don't
mix the two methods: if you've already run the files in the SQL Editor, `db push` will try to run
them again and fail.

## After running them

- **Redeploy `delete-account`** (Edge Functions → delete-account → Code → paste the new
  `supabase/functions/delete-account/index.ts` → Deploy). It now also removes the user's meal
  photos when they delete their account.
- Open the app. On the next login (or app start while logged in) the onboarding answers on the
  phone are copied into `profiles`. Check: **Table Editor → profiles** has your row.

## How the rules work

- Every table has RLS on. A signed-in user can read, add, change and delete **only their own rows**
  (`user_id`, or `id` for `profiles`, equals their login id). `meal_items` belong to whoever owns
  their meal. Logged-out (anonymous) requests get no access at all.
- Photos go in `meal-photos/<user id>/<file>`. Users can only see and change files in their own
  folder. The bucket is private: photos are never available at a public link. The app uses the
  user's login to download them or to make a short-lived signed URL.
- Deleting a user (Delete my account) deletes all their rows automatically (`on delete cascade`).
  The Edge Function removes their photos first.
- `meals.total_*` are kept up to date by a trigger whenever that meal's `meal_items` change, so
  don't write the totals yourself.

## What uses the database today

- **profiles:** yes.
  - Onboarding answers are saved on the phone before login (`lib/profile.tsx`), then
    uploaded after login (`lib/profileSync.ts`).
  - After that, Supabase is the main copy:
    - Settings fetches the latest copy when opened.
    - Changes save to Supabase first.
    - The phone keeps a copy so the app opens offline.
  - If someone fills in onboarding on a new phone and then logs in to an existing account, the
    newer copy wins.
- **meals / meal_items / weight_logs / meal_plans / meal-photos:** the tables are ready, but the
  app still keeps its food log on the phone (`lib/foodLog.tsx`). Moving the log, photos, weight
  tracking and plans to Supabase is a later step.

## Columns at a glance

- **profiles:**
  - `id` (= user id), `name`, `sex`, `birth_year`
  - `height_cm` + `height_unit`, `weight_kg` + `weight_unit`
  - `activity_level`, `country_code`, `body_fat_pct`, `body_type`
  - `goal`, `pace` (target speed), `diet` (food preference), `allergies`
  - `targets` (JSON from `lib/nutrition.ts`)
  - `onboarded_at`, `created_at`, `updated_at`
- **meals:** `id`, `user_id`, `meal_date`, `meal_type` (breakfast / lunch / dinner / snack),
  `photo_path`, `total_calories`, `total_protein_g`, `total_carbs_g`, `total_fat_g`,
  `total_fibre_g`, `created_at`, `updated_at`
- **meal_items:** `id`, `meal_id`, `food_name`, `portion`, `grams`, `calories`, `protein_g`,
  `carbs_g`, `fat_g`, `fibre_g`, `source` (ai / database / manual), `created_at`
- **weight_logs:** `id`, `user_id`, `log_date`, `weight_kg` (one per day), `created_at`
- **meal_plans:** `id`, `user_id`, `start_date`, `plan` (JSON), `created_at`, `updated_at`

The app works in metric, so heights and weights are stored in cm and kg. Age is stored as
`birth_year`, so it goes up by itself each year.
