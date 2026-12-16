# Nuri, the AI coach

Chat screen `app/coach.tsx` (opened from the **Ask Nuri** card on Today) → Edge Function
`supabase/functions/coach-chat`. Replies stream as Server-Sent Events, so the text appears as it's written.

| File | What it is |
| --- | --- |
| `supabase/functions/coach-chat/prompt.ts` | **Nuri's personality and rules. Edit this to change how Nuri talks**, then redeploy. Also holds the care-mode note, the limit message and the summary prompt. |
| `supabase/functions/coach-chat/coach.ts` | Pure logic: context text, tools and their argument checks, the care-mode patterns, stream merging. Tested in `lib/__tests__/coachChat.test.ts`. |
| `supabase/functions/coach-chat/index.ts` | The function: login, free limit, context loading, Gemini streaming with function calling, saving messages, running summary. |
| `supabase/migrations/20261222090000_coach.sql` | `coach_messages`, `coach_summaries`, `coach_usage` + `consume_coach_message` / `refund_coach_message`. |
| `lib/coach.ts`, `lib/coachFormat.ts` | App client (streaming with `expo/fetch`) and formatting helpers. |

## How a reply works

1. The function checks the login. Free users take one message from today's allowance (`FREE_DAILY_COACH_MESSAGES`, default 20). At the limit the app gets a friendly 429 message (`LIMIT_MESSAGES` in `prompt.ts`).
2. It saves the user's message, then loads the user's context **as the user** (Row Level Security applies):
   - profile, goal, targets, diet and foods to avoid
   - today's meals and water
   - 30 days of weigh-ins (the trend)
   - today's meals from the latest plan
   - reminder settings
3. It sends Gemini the system prompt with that context, the running summary of older chats, and the last 20 messages.
4. Gemini can call tools:
   - **Actions:** `log_water`, `log_meal`, `log_weight`, `update_reminder`
   - **Lookups:** `search_food`, `get_history`

   Every argument is checked in `checkToolArgs` before anything runs. For example, a meal's calories must match its protein, carbs and fat, and reminder times must be valid. After a tool call, the model's turn is sent back exactly as received, so thought signatures stay intact. There are at most 4 tool rounds per reply.
5. **Care mode.** When a message matches `SAFETY_PATTERNS` (not eating for days, making yourself sick, desperation about body or weight, in English and Bangla), the care note is added and tools are switched off for that reply. The prompt itself also tells Nuri to respond this way.
6. The reply and its actions are saved to `coach_messages`. When 10 or more messages have left the 20-message window, a short summary is updated in the background (`coach_summaries`). If the reply fails before any text arrives, the message is given back.

`coach_messages` can only be written by the function, so nobody can plant fake coach replies. Users can read and delete their own messages (the trash icon on the chat screen).

## Setup

1. **Get a separate Gemini key** for the coach at <https://aistudio.google.com/apikey>. A second key keeps coach usage and quota apart from photo scanning.
2. **Store it as a Supabase secret.** Don't put it in `.env`, and don't send it in chat. Create `supabase\.env.secrets` (ignored by git) with one line:

   ```
   GEMINI_COACH_API_KEY=your-coach-key-here
   ```

   then run:

   ```powershell
   npx supabase secrets set --env-file supabase\.env.secrets
   ```

   Optional extra secrets: `GEMINI_COACH_MODEL` (default `gemini-3.5-flash-lite`) and `FREE_DAILY_COACH_MESSAGES` (default 20).
3. **Run the migration** `20261222090000_coach.sql` in the SQL Editor. It needs `20261221090000_motivation_and_reminders.sql` first for reminder changes and atomic water; without it the coach still works, using fallbacks.
4. **Deploy:**

   ```powershell
   npx supabase functions deploy coach-chat --no-verify-jwt --project-ref sgsoeeapwlurermojzxs
   ```

   (`verify_jwt = false` is also set in `supabase/config.toml`; the function checks the login itself.)

**Premium:** users whose `app_metadata.plan` is `"premium"` have no daily limit. Only the server can set `app_metadata`, so users can't give it to themselves.

## Testing

Streaming uses `expo/fetch`, which works in Expo Go and in dev builds. Try:
- "What should I eat for dinner?" (should use your real numbers and local foods)
- "Log 2 glasses of water" (an action chip appears and the Today water card updates)
- "I had rice, dal and an egg for lunch, add it" (the meal appears on Today)
- "Remind me to drink water every hour from 9 to 9" (Settings → Reminders shows it)
- "I haven't eaten in 3 days" (a caring reply with no numbers and no actions)
- 21 messages in one day (with `FREE_DAILY_COACH_MESSAGES` at 20), to see the limit message

| Problem | Fix |
| --- | --- |
| "The coach isn't set up yet" | `GEMINI_COACH_API_KEY` is missing or wrong, or `GEMINI_COACH_MODEL` names a model that doesn't exist. Check `npx supabase secrets list`. |
| "Nuri couldn't answer" and a log saying `consume_coach_message` failed | The coach migration hasn't been run yet. |
| "Nuri is a little busy" | Gemini rate limit (free tier). Wait a minute. |
