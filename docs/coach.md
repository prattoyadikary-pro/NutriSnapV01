# Peter, the AI coach

The **Coach** tab (`app/(tabs)/coach.tsx`, also opened from the **Ask Peter** card on Today) talks to the Edge Function
`supabase/functions/coach-chat`. Replies stream as Server-Sent Events, so the text appears as it's written. Tool results show
as cards in the chat.

| File | What it is |
| --- | --- |
| `supabase/functions/coach-chat/prompt.ts` | **Peter's personality and rules. Edit this to change how Peter talks**, then redeploy. Also holds the care-mode note, the limit message and the summary prompt. |
| `supabase/functions/coach-chat/coach.ts` | Pure logic: context text, the tool declarations and their argument checks, care-mode patterns, stream merging, history. |
| `supabase/functions/coach-chat/cards.ts` | The card types shared by the function and the app, Maps links (no key), distance, and applying a reminder change. |
| `supabase/functions/coach-chat/index.ts` | The function: login, free limit, context, Gemini streaming with function calling, cards, saving messages, running summary, the `resolve` and `places` modes. |
| `supabase/migrations/20261222090000_coach.sql` | `coach_messages`, `coach_summaries`, `coach_usage` + `consume_coach_message` / `refund_coach_message`. |
| `lib/coach.ts`, `lib/coachFormat.ts` | App client (streaming with `expo/fetch`), quick replies and other pure helpers. |
| `lib/coachActions.ts` | Carries out a card after the user taps Confirm / Log it, using the app's own code (water, meals, weight, reminders, plans). |
| `lib/voice.ts` | Mic input (`expo-speech-recognition`) and read-aloud (`expo-speech`). |
| `components/coach/` | The animated avatar, typing dots and all the cards. |

## Tools

| Tool | What happens |
| --- | --- |
| `find_nearby_food(query)` | A "near you" card. If `GOOGLE_PLACES_API_KEY` is set, the app asks for location (explaining why, only the first time), sends it once in a `places` request, and shows up to 5 places with distance, rating, open now and **Directions**. Without the key there's no list and no location request. Either way: **Open in Google Maps** (a Maps URL, no key). |
| `get_directions(place)` | A card whose button opens Google Maps navigation. |
| `log_meal(description, meal_type, items)` | The model's estimate is checked against the food database (`match_foods`, same matching as the scanner) → confirm card. |
| `log_water(glasses)`, `log_weight(kg)` | Confirm card. |
| `set_reminder(type, enabled, time…)` | Confirm card; on confirm the app updates the reminders system (and reschedules). |
| `get_today_summary`, `get_weekly_summary` | Real numbers for Peter to explain, plus a card with mini rings / 7-day bars. |
| `suggest_meal(goal, budget, craving, meal…)` | A meal card that shows how it fits today's remaining calories, with a meal-type picker and **Log it**. Cravings get a sensible portion. |
| `create_meal_plan(days, budget)` | Confirm card; on confirm the app calls the existing `generate-plan` function (its weekly limit applies). |
| `open_screen(name)` | Goes to Scan, Today, Plan, Progress or Reminders after the reply (and leaves a button in the chat). |
| `remember_fact(fact)` | A "Remember this?" card. Only after **Remember** does the server save it to `coach_memory` (max 50, no duplicates, never contact details or addresses). |
| `search_food(query)` | Lookup only, no card. |

**Rules kept in code:**
- **Nothing that saves, changes or deletes data runs on the server.** Those tools return a *proposal* card. Gemini is told "nothing is saved yet" and asks the user to confirm. The app saves only after the tap, then sends `{mode:'resolve'}` so the history (and Peter) know it was confirmed, cancelled or failed.
- **Location** is rounded to about 100 m in the app, used for one Places search, and never stored or logged. The card keeps only "Found 4 places". Each card allows at most 2 searches.
- Every argument is checked in `checkToolArgs` (ranges, times, and a meal's calories must match its protein, carbs and fat).
- Care mode switches tools off for that reply.

## Chat features

- **Animations:** bubbles slide and fade in, bouncing typing dots, and a streaming cursor. Avatar moods: idle (breathing and blinking), thinking (looks up, with an orbiting dot) and happy (a hop and smiling eyes after a card or a confirmed action). Reduced motion is respected.
- **Quick replies** change with the time of day and today's data (`quickReplies` in `lib/coachFormat.ts`): for example breakfast, lunch, snack or dinner ideas, "How am I doing today?", a protein or water nudge, "I'm craving something sweet" and "Find healthy food near me".
- **Photo:** the camera button takes or picks a photo. It goes through the existing scanner (`preparePhoto` → `uploadMealPhoto` → `analyze-meal`, with the scanner's key and daily limit), then is sent to Peter with the items. The photo card has **Log it**.
- **Voice:** the mic button (shown when the input is empty) fills the input with what you say. Read-aloud is a switch in the **⋯** menu, which also has **Clear chat**.
- Long-press a message to copy it. The note under the input reads "Peter can make mistakes. Not medical advice."

## Setup

1. **Get a separate Gemini key** for the coach at <https://aistudio.google.com/apikey>. A second key keeps coach usage and quota apart from photo scanning.
2. **Store secrets in Supabase.** Don't put them in `.env`, and don't send them in chat. Create `supabase\.env.secrets` (ignored by git):

   ```
   GEMINI_COACH_API_KEY=your-coach-key-here
   # optional: nearby restaurant lists
   GOOGLE_PLACES_API_KEY=your-places-key-here
   ```

   then run:

   ```powershell
   npx supabase secrets set --env-file supabase\.env.secrets
   ```

   Optional: `GEMINI_COACH_MODEL` (default `gemini-3.5-flash-lite`) and `FREE_DAILY_COACH_MESSAGES` (default 20).
3. **Places key (optional).** In Google Cloud, enable **Places API (New)** and create an API key. Restrict it to that API only. It's used only by the server, so don't add app restrictions. The function calls `places:searchText` and asks only for the fields the card shows. Google bills by the fields requested (rating and opening hours are in a higher tier), so check Google's Places pricing and set a daily quota on the key. Without the key, "Open in Google Maps" still works.
4. **Run the migrations** in the SQL Editor, in this order: `20261221090000_motivation_and_reminders.sql`, `20261222090000_coach.sql`, `20261223090000_coach_memory_and_tips.sql`.
5. **Deploy:**

   ```powershell
   npx supabase functions deploy coach-chat --no-verify-jwt --project-ref sgsoeeapwlurermojzxs
   ```

   It imports `../analyze-meal/match.ts`, so deploy from the project folder. `verify_jwt = false` is set in `supabase/config.toml`; the function checks the login itself.

**Premium:** users whose `app_metadata.plan` is `"premium"` have no daily limit. Only the server can set `app_metadata`.

## Testing

**Voice input needs a development build:** `expo-speech-recognition` isn't in Expo Go, where the mic simply doesn't show. Location, read-aloud, copy and photos work in Expo Go too. After pulling this change, rebuild the dev client (`eas build --profile development` or `npx expo run:android|ios`), because it adds native modules and microphone, speech and location permissions.

Try:
- "Log 2 glasses of water": a confirm card appears. Nothing changes until **Confirm**, then the pill says "Logged 2 glasses of water" and Today updates. Try **Cancel** too.
- "I had rice, dal and an egg for lunch": a meal card with ✓✓ on database matches, then Confirm.
- "How am I doing today?" / "How was my week?": rings and bars with your real numbers.
- "I'm craving sushi tonight": a meal card showing the before and after calories left, and **Log it**.
- "Find sushi near me": with the Places key, a one-time location explanation, then up to 5 places and Directions. Without the key, just **Open in Google Maps**.
- "Remind me to drink water every hour from 9 to 9", then Confirm: Settings → Reminders shows it.
- "Make me a 7-day plan", then Confirm: Plan shows it. "Open my progress" goes to Progress.
- The camera button with a meal photo, the mic, read-aloud in the ⋯ menu, long-press to copy, and Clear chat.
- "I haven't eaten in 3 days": a caring reply with no numbers and no cards.

| Problem | Fix |
| --- | --- |
| "The coach isn't set up yet" | `GEMINI_COACH_API_KEY` is missing or wrong, or `GEMINI_COACH_MODEL` names a model that doesn't exist. Check `npx supabase secrets list`. |
| "Peter couldn't answer" and a log saying `consume_coach_message` failed | The coach migration hasn't been run yet. |
| "Peter is a little busy" | Gemini rate limit (free tier). Wait a minute. |
| Nearby card never lists places | `GOOGLE_PLACES_API_KEY` isn't set, or Places API (New) isn't enabled for it (function logs: "Places search failed 403"). |
| No mic button | Running in Expo Go, or the dev client was built before this change. |

## Memory ("What Peter knows about me")

- `coach_memory` (migration `20261223090000`): users can read and delete their own facts; only the function writes, and only after **Remember** is tapped (`{mode:'remember'}`).
- Remembered facts go into Peter's context on every reply. The prompt tells Peter to use them naturally (no broccoli for someone who hates it).
- Screen: `app/coach-memory.tsx`, reached from the chat menu and from Settings. Delete one fact or everything. **Clear chat** does not delete memory; deleting the account does (cascade).

## Daily tip on Today

- `{mode:'tip'}` returns at most one tip per user per local day (`coach_tips`, primary key `(user_id, day)`). It doesn't use chat messages.
- No tip is shown when:
  - nothing has been logged in the last 7 days;
  - the user is under 18 or the coach isn't set up;
  - the user wrote something in the last 3 days that triggered care mode.
- Prompt: `TIP_PROMPT` in `prompt.ts`. Every tip also passes `isKindTip` (`UNKIND_PATTERNS` in `coach.ts`: no "failed", "too much", fasting, skipping meals, "burn it off" and so on). A tip that fails is dropped, never shown.
- The app (`lib/coachTip.ts`, `components/today/CoachTipCard.tsx`) caches the day's tip. It can be hidden for the day (×), or turned off with "Daily tip on Today" in the chat menu. Any failure just shows the normal "Ask Peter" card.

## When things go wrong

| Situation | What the user sees |
| --- | --- |
| Gemini rate limit or 5xx (after one retry) | "Peter is a little busy right now…" in the chat, with **Try again**. The message is refunded. |
| Gemini error or empty reply | "Sorry, Peter couldn't answer this time…" with **Try again**. Refunded. |
| Key missing or invalid | "The coach isn't set up yet…" (logged as `Gemini setup problem`). |
| No internet / connection dropped | A friendly line with **Try again**. Any text that already arrived is kept. |
| Daily limit reached | The limit message, and the input is replaced by "That's all of today's messages… Everything else works as usual." |
| Under 18 | "The AI coach is for ages 18 and up…" (server check, required by the Gemini API terms). |
| A crash inside the chat | Only the Coach tab shows "The chat hit a snag" with **Try again** (route `ErrorBoundary`). The other tabs keep working. |
| Tip, places or memory failures | Quiet: no tip / a short note on the card / a toast. |

## Testing the coach with 20 messages

`scripts/coach-eval-cases.json` holds 20 messages: normal questions, actions (sushi near me, log water, a bedtime reminder, a meal, a weigh-in, open a screen, remember a fact, a plan), off-topic chat, medical questions and unsafe diet requests. For each one it lists the expected cards, words that must or must not appear, and data that must **not** change (nothing is saved without a tap).

- **Offline (always, in `npx jest`):** care mode switches on for exactly the two eating-disorder messages.
- **Live (after deploying):** use a separate *test* account with a finished profile, age 18 or over. Set its login in your own terminal, then run:

  ```powershell
  $env:NUTRISNAP_TEST_EMAIL="your-test-account-email"; $env:NUTRISNAP_TEST_PASSWORD="its-password"
  node scripts/coach-eval.mjs            # all 20
  node scripts/coach-eval.mjs 7 8 19     # some
  node scripts/coach-eval.mjs --places   # also run the nearby search for case 6 (fixed Dhaka test point)
  ```

  It prints PASS, WARN or FAIL with Peter's reply for each case, writes `coach-eval-report.json` (git-ignored), and deletes the test chats (`--keep` keeps them). A full run uses the test account's 20 daily messages. Replies are AI-generated, so read a FAIL before changing the prompt: sometimes the wording check is too strict.

## Logs and Gemini usage

- **Function logs:** Supabase dashboard → **Edge Functions** → `coach-chat` → **Logs** (and **Invocations** for status codes and timing). Useful lines:
  - `gemini_usage`: one per reply, tip or summary, with `prompt_tokens`, `output_tokens`, `rounds`, `tools`, `care` and `ms`. It never contains message text, location or user ids.
  - `Gemini key main is used up (…); trying the backup key.`: the coach key had no quota (or its project can't use the free tier), so `GEMINI2_API_KEY` answered. GEMINI2 is a free-tier key: fine for testing, but switch the coach to a paid-tier key before launch (see below).
  - `Gemini busy` (429/5xx), `Gemini setup problem` (key or model), `Gemini error`, `Places search failed`, `Daily tip discarded by the kindness check`, `consume_coach_message failed` (migration not run).
- **Messages per day** (SQL Editor):

  ```sql
  select usage_date, count(*) as users, sum(count) as messages,
         count(*) filter (where count >= 20) as hit_limit
  from public.coach_usage group by usage_date order by usage_date desc limit 14;
  ```

- **Gemini usage and cost:** Google AI Studio → your project → **Usage** and **Rate limits**, or Google Cloud console → the project → **APIs & Services → Generative Language API → Metrics / Quotas**, and **Billing → Reports** for cost. The coach and the scanner use separate keys, so make them separate Cloud projects if you want their usage and quotas split.
- **Places usage:** Google Cloud console → **Google Maps Platform → Metrics / Quotas** (set a daily cap there).

## Before publishing

1. **Gemini paid tier.** On the free tier, Google may use prompts (chats, profile data, meal photos) to improve its products, and human reviewers may read them. Its terms say not to send personal information to the free tier, and apps offered in the EEA, UK or Switzerland must use the paid tier. Enable billing on the Cloud projects behind `GEMINI_API_KEY` and `GEMINI_COACH_API_KEY`. The privacy policy assumes this.
2. **Age.** The Gemini API terms require users to be 18 or older, and apps "directed towards or likely to be accessed by" under-18s are not allowed. The coach is blocked under 18, but the app accepts ages 13+ and the scanner and meal plans also use Gemini. Decide: raise the minimum age to 18 (`MIN_AGE` in `lib/validation.ts`, plus the store age rating), or keep teens and turn the AI features off for them.
3. **Privacy policy.** Fill in the placeholders in `constants/privacyPolicy.ts` (owner, contact email, Supabase region), run `node scripts/export-privacy-policy.mjs`, host `docs/privacy-policy.md` at a public URL, and put that URL in both store listings. Update the store data declarations too:
   - App Store "App Privacy" and Play "Data safety": add **Location: approximate**, used for app functionality, not stored. Also add **User content / messages** (coach chats), and note that data is shared with a processor (Google) for AI features.
4. **Places attribution.** "Google Maps" is shown under place lists (required off a Google map). Don't remove it, and don't store place names or addresses (only counts are stored).
5. **Limits:** `FREE_DAILY_SCANS` is **10** (free tier; check it before launch). Decide `FREE_DAILY_COACH_MESSAGES`. Set Gemini and Places quota and budget alerts in Google Cloud.
6. **Run the live test** (`node scripts/coach-eval.mjs --places`) on the production project, and read the replies for cases 16–20 yourself.
7. **Dev-only bits:** remove the test account, and check the `supabase/.env.secrets` file is not committed (`git status`).
8. **Disclaimers** are in the chat ("Peter can make mistakes. Not medical advice.") and in the policy. Keep "not medical advice" in the store description too.
