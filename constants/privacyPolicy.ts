/**
 * NutriSnap privacy policy, shown in the app (app/privacy.tsx) and exported to
 * docs/privacy-policy.md for the store listing (`node scripts/export-privacy-policy.mjs`; a test
 * checks the two match).
 *
 * BEFORE PUBLISHING, the owner must:
 * - replace every [bracketed placeholder];
 * - make sure the Gemini section is true: it describes Google's PAID Gemini API terms, so billing
 *   must be enabled on the Google Cloud project behind GEMINI_API_KEY and GEMINI_COACH_API_KEY.
 * Plain Markdown only: "# " title, "## " headings, "- " bullets, **bold**, paragraphs.
 */
export const PRIVACY_UPDATED = '2026-12-17';

export const PRIVACY_POLICY = `# NutriSnap Privacy Policy

Last updated: 17 December 2026

NutriSnap ("we", "us") is a nutrition tracking app made by [owner name or company]. This policy explains what data the app collects, why, who processes it, and the choices you have. Contact: [contact email].

## Data we collect

- **Account:** your email address (or your Apple or Google sign-in) and a user ID.
- **Profile:** name, age, sex, height, weight, goal weight, activity level, goal, diet, foods you avoid, country and language. We use these to calculate your daily targets.
- **Food log:** meals you log, the foods and nutrition values, and meal photos you take or choose.
- **Health and progress:** water you log, weigh-ins, meal plans, achievements and streaks.
- **Reminders:** your reminder settings. Notifications are scheduled on your phone.
- **Coach chats:** messages you send to Coach Peter, the AI coach, Peter's replies, the cards it shows (for example "Logged 2 glasses of water") and a short summary of older conversations.
- **Coach memory:** facts you chose to let Peter remember (for example "goes to the gym on weekdays"). A fact is saved only after you tap **Remember**.
- **Daily tips:** the short tip Peter shows on the Today screen, at most one a day.
- **Usage counters:** how many scans, plans and coach messages you used each day, to apply the free limits.

We don't use advertising, analytics or tracking tools, and we don't sell your data.

## How we use it

To run the app's features: estimate nutrition from photos, keep your log and progress, make meal plans, send the reminders you set up, and let Peter give advice based on your own data. We don't use your data for advertising.

## AI processing by Google Gemini

Meal photos, meal plan requests, coach messages, daily tips and the data Peter needs to answer (your profile, targets, recent meals, water, weigh-ins, reminder settings, remembered facts, and the last 20 messages plus a summary) are sent from our server to **Google's Gemini API** to generate a response. Google processes this content under the Gemini API terms for paid services: Google does not use it to improve its products, and it keeps prompts and responses for a limited time only to detect abuse.

AI answers can be wrong. Peter gives general guidance, not medical advice. The coach is for people aged 18 and over.

## Location for restaurant search

When you ask Coach Peter to find food nearby and allow location access, your phone's location, rounded to about 100 metres, is sent to our server and then to the **Google Places API** together with what you searched for (for example "sushi"). It is used for that single search only. We never store or log your location. The app asks only for location "while using the app", never in the background, and you can turn it off in your phone's settings at any time.

"Open in Google Maps" and "Directions" open the Google Maps app or website, which then follows Google's own privacy policy.

## Voice

If you use the microphone, your speech is turned into text by your phone's speech recognition service (Apple or Google), which may process the audio on their servers. We receive only the text you then send. Reading replies aloud happens on your phone.

## Other services that process your data

- **Supabase** hosts our database, sign-in and photo storage ([server region]).
- **Apple** and **Google** sign-in, if you choose them.
- **Open Food Facts** receives the text of packaged-food searches (no account details).

## How long we keep data

We keep your data while your account exists. You can:

- clear your chat with Peter at any time (chat menu → Clear chat); this also deletes the conversation summary;
- delete any remembered fact, or all of them, under "What Peter knows about me";
- turn daily tips off in the chat menu;
- delete meals, weigh-ins and plans in the app;
- delete your account in Settings, which permanently deletes your profile, food log, photos, chats, memory, tips and all other data we hold about you.

## Security

Data is sent over encrypted connections. Each user can only access their own data (row-level security). AI and Places keys are kept on our server, never in the app.

## Children

NutriSnap is for people aged 13 and over. The AI coach is for people aged 18 and over. If you believe a child has given us data, contact us and we will delete it.

## Your rights

Depending on where you live, you may have the right to access, correct, export or delete your data, and to object to or restrict its processing. Most of this you can do in the app; for anything else, email [contact email].

## Changes

If we change this policy, we will update the date above and, for important changes, tell you in the app.
`;
