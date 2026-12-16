# Nuri, the AI coach

The **Coach** tab (`app/(tabs)/coach.tsx`, also opened from the **Ask Nuri** card on Today) talks to the Edge Function
`supabase/functions/coach-chat`. Replies stream as Server-Sent Events, so the text appears as it's written. Tool results show
as cards in the chat.

| File | What it is |
| --- | --- |
| `supabase/functions/coach-chat/prompt.ts` | **Nuri's personality and rules. Edit this to change how Nuri talks**, then redeploy. Also holds the care-mode note, the limit message and the summary prompt. |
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
| `get_today_summary`, `get_weekly_summary` | Real numbers for Nuri to explain, plus a card with mini rings / 7-day bars. |
| `suggest_meal(goal, budget, craving, meal…)` | A meal card that shows how it fits today's remaining calories, with a meal-type picker and **Log it**. Cravings get a sensible portion. |
| `create_meal_plan(days, budget)` | Confirm card; on confirm the app calls the existing `generate-plan` function (its weekly limit applies). |
| `open_screen(name)` | Goes to Scan, Today, Plan, Progress or Reminders after the reply (and leaves a button in the chat). |
| `search_food(query)` | Lookup only, no card. |

**Rules kept in code:**
- **Nothing that saves, changes or deletes data runs on the server.** Those tools return a *proposal* card. Gemini is told "nothing is saved yet" and asks the user to confirm. The app saves only after the tap, then sends `{mode:'resolve'}` so the history (and Nuri) know it was confirmed, cancelled or failed.
- **Location** is rounded to about 100 m in the app, used for one Places search, and never stored or logged. The card keeps only "Found 4 places". Each card allows at most 2 searches.
- Every argument is checked in `checkToolArgs` (ranges, times, and a meal's calories must match its protein, carbs and fat).
- Care mode switches tools off for that reply.

## Chat features

- **Animations:** bubbles slide and fade in, bouncing typing dots, and a streaming cursor. Avatar moods: idle (breathing and blinking), thinking (looks up, with an orbiting dot) and happy (a hop and smiling eyes after a card or a confirmed action). Reduced motion is respected.
- **Quick replies** change with the time of day and today's data (`quickReplies` in `lib/coachFormat.ts`): for example breakfast, lunch, snack or dinner ideas, "How am I doing today?", a protein or water nudge, "I'm craving something sweet" and "Find healthy food near me".
- **Photo:** the camera button takes or picks a photo. It goes through the existing scanner (`preparePhoto` → `uploadMealPhoto` → `analyze-meal`, with the scanner's key and daily limit), then is sent to Nuri with the items. The photo card has **Log it**.
- **Voice:** the mic button (shown when the input is empty) fills the input with what you say. Read-aloud is a switch in the **⋯** menu, which also has **Clear chat**.
- Long-press a message to copy it. The note under the input reads "Nuri can make mistakes. Not medical advice."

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
4. **Run the migration** `20261222090000_coach.sql` in the SQL Editor, after `20261221090000_motivation_and_reminders.sql`.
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
| "Nuri couldn't answer" and a log saying `consume_coach_message` failed | The coach migration hasn't been run yet. |
| "Nuri is a little busy" | Gemini rate limit (free tier). Wait a minute. |
| Nearby card never lists places | `GOOGLE_PLACES_API_KEY` isn't set, or Places API (New) isn't enabled for it (function logs: "Places search failed 403"). |
| No mic button | Running in Expo Go, or the dev client was built before this change. |
