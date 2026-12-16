# Food database

NutriSnap has a shared food table, `public.foods`. It is used to:

- **Search food:** the Search food screen. Database results show as you type; packaged foods
  from Open Food Facts appear when you tap the button.
- **Meal scans:** `analyze-meal` matches each food Gemini finds to this table. If there is a close
  match, the meal uses the **database nutrition per 100 g** with **Gemini's gram estimate**. The
  app shows a tick and "Nutrition from our food database".

Each row stores nutrition per 100 g as eaten, a typical serving (for example 250 g = 1 plate), local
names (Latin script and Bangla) and where the numbers came from (`source`, `source_ref`,
`verified`).

## What's in it

| Source | Rows | `source` | `verified` | Notes |
| --- | --- | --- | --- | --- |
| USDA FoodData Central, SR Legacy (April 2018) | 178 | `usda` | true | Common staples, fruit, vegetables, meat, fish, dairy, eggs, oils, nuts, breads, drinks. `source_ref` = FDC id. Shown in every country. |
| Bangladeshi foods and dishes | 183 | `estimate` | **false** | Rice dishes, breads, dal, bhorta, bhaji, fish, meat curries, egg dishes, street food, sweets and pitha, drinks, fruit. Shown to users whose country is Bangladesh. |

**The Bangladeshi values are estimates and still need checking.** They are typical values for home
and restaurant recipes, and recipes vary, especially in how much oil they use. Every row and its
status is listed in [bd-foods-checklist.md](bd-foods-checklist.md). In the app, these rows show
"Typical values (estimate)".

## Official sources for checking the Bangladeshi values

1. **Food Composition Table for Bangladesh (FCTB), 2013.** Institute of Nutrition and Food Science
   (INFS), University of Dhaka, published with support from FAO. It covers about 380 foods,
   mostly raw ingredients, with some cooked dishes. **Start here.** It's listed among the Asian
   tables on the FAO/INFOODS site (https://www.fao.org/infoods/).
2. **FAO/INFOODS guidelines** for building and checking food composition data (food matching,
   checking data, and calculating recipes with yield and nutrient retention factors). Use these
   to work out cooked dishes such as curries, bhuna and biryani from FCTB ingredients and a
   standard recipe. They're on the same FAO/INFOODS site.
3. **USDA FoodData Central** (https://fdc.nal.usda.gov/) for foods that are the same everywhere
   (eggs, milk, fruit). It's public domain (CC0).

How to check a row:

1. Find the closest FCTB entry. For a dish, add up its ingredients using a recipe and the
   FAO/INFOODS yield factors.
2. Correct the numbers in `scripts/data/bd-foods.json`. The format is
   `[ref, name, local names, category, serving g, serving unit, protein, carbs, fat, fibre]`, all
   per 100 g. kcal is worked out from these.
3. Add an 11th element saying what you checked it against, for example `"FCTB 2013 code 0123"`.
   That marks the row verified.
4. Run the script again (see below) and run the new SQL.

## Open Food Facts (packaged foods)

- The app searches https://search.openfoodfacts.org only when the user taps "Search packaged
  foods" (or presses search on the keyboard when there are few database results). Open Food Facts
  allows about 10 searches a minute per user.
- Products without calories are skipped. Packaged foods aren't copied into `foods`: a starred
  product is stored as a snapshot in `favorite_foods`, and a logged one becomes a `meal_items`
  row with `source = 'off'`.
- **Licence:** the data is under the Open Database License (ODbL). The app must show the credit
  "Packaged food data © Open Food Facts contributors (ODbL)", which appears under the results.
  If you ever copy their data into your own database, ODbL share-alike rules apply.

## Re-running the import

The script needs no Supabase keys. It writes SQL that you run in the dashboard.

1. Download the USDA SR Legacy JSON (the "SR Legacy" download on
   https://fdc.nal.usda.gov/download-datasets, about 14 MB zipped) and unzip it anywhere
   outside the project.
2. Run:

   ```sh
   node scripts/build-foods-seed.mjs --usda path/to/FoodData_Central_sr_legacy_food_json_2018-04.json
   ```

   The script checks every row (value ranges, protein + carbs + fat ≤ 100 g, fibre ≤ carbs,
   kcal vs macros) and stops on errors. It writes `supabase/seed/foods_seed.sql` and
   `docs/bd-foods-checklist.md`.
3. Open Supabase → **SQL Editor**, paste `supabase/seed/foods_seed.sql`, and run it. It upserts
   on `(source, source_ref)`, so it's safe to run again.

To add a USDA food, add `[display name, exact-description regex, serving g, unit, local names]` to
`scripts/data/usda-foods.json`. The regex must match exactly one SR Legacy description.

## Database objects

- `foods`: signed-in users can read it. Nobody can write to it from the app (only the SQL Editor
  or the service role can).
- `favorite_foods`: each user's starred foods, readable and writable only by that user.
- `search_foods(q, p_country, p_limit)`: trigram search on names and local names. The user's
  country ranks higher, and other countries' foods are hidden.
- `match_foods(p_items, p_country, p_min_score)`: used by `analyze-meal` (service role). It
  returns at most one food per AI item, with a similarity of at least 0.55.
- `log_meal(p_meal, p_items)`: saves a meal and its items in one transaction (RLS still applies).
- `meal_items` now also stores `local_name`, `confidence`, `food_id` and `ai_grams`.
