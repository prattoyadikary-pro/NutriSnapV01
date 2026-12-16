This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code outside `app/`: UI in `components/`, logic and hooks in `lib/`, design tokens (colours, spacing, radius, typography) in `constants/`.
- Bottom tabs use `Tabs` from `expo-router/js-tabs` (the `expo-router` root export is deprecated).
- The user profile (onboarding answers) lives in `lib/profile.tsx` (`ProfileProvider` / `useProfile`, stored in AsyncStorage, metric units). `app/_layout.tsx` gates routes with `Stack.Protected`: no profile → `onboarding`, profile → `(tabs)`. Onboarding steps are registered in `components/onboarding/steps.ts`; validation rules live in `lib/validation.ts`.
- Calorie and macro targets come from `lib/nutrition.ts` (pure functions, unit-tested in `lib/__tests__/nutrition.test.ts`; run `npm test`). Always compute targets from the saved profile with `calculateTargets`; never store them, so editing the profile in Settings (`app/settings/`) recalculates everything. Keep the safety rules (calorie floor, 1%/week loss cap, teens at maintenance) covered by tests when changing the maths.
- Auth uses Supabase (`lib/supabase.ts` client, `lib/auth.tsx` provider + actions, screens in `app/(auth)/`). Flow: no profile → onboarding; profile but no session → `(auth)`; both → app. Email confirmation and password reset use 6-digit email codes (`verifyOtp`), not links. Google uses the browser OAuth flow (PKCE, works in Expo Go); Apple uses native `expo-apple-authentication` with a hashed nonce. Account deletion goes through the `delete-account` Edge Function in `supabase/functions/` (Deno; excluded from tsconfig). Config lives in `.env` (gitignored; see `.env.example` and `docs/supabase-setup.md`). Only the publishable key may ever be in the app.
- Meal scanning: Scan tab → `lib/scan.ts` (resize to 1024 px JPEG → upload to private bucket `meal-photos/<uid>/…` → invoke Edge Function `supabase/functions/analyze-meal` with `{ photoPath, timeZone }`). The function checks the login and path, counts the scan in `scan_usage` via `consume_scan` (free limit `FREE_DAILY_SCANS`, default 5; `refund_scan` on failure), downloads the photo and asks Google Gemini over REST (`generateContent` with `responseJsonSchema`; default model `gemini-3.5-flash-lite`, overridable with the `GEMINI_MODEL` secret; free tier). Prompt and country dish hints live in `prompt.ts`; `validate.ts` is pure and tested from jest (`lib/__tests__/analyzeMealValidate.test.ts`); invalid JSON is retried once. The key is the Supabase secret `GEMINI_API_KEY`: never call Gemini from the app or put the key in `.env`. Always pass the result through `parseMealAnalysis` (`lib/meals.ts`). After validation the function matches items to `public.foods` via the `match_foods` RPC (`match.ts`, pure, tested in `lib/__tests__/analyzeMealMatch.test.ts`): matched items use database per-100 g nutrition with the AI's grams. Results UI: `components/scan/` (`FoodItemCard` portion controls use `withGrams` / `portionPresets` / `portionRange` from `lib/meals.ts`); in-app camera is `app/scan-camera.tsx` (expo-camera), handing the photo back through `lib/photoHandoff.ts`. Logged meals live in Supabase only: `lib/foodLog.tsx` loads the last 30 days of `meals` + `meal_items` and saves with the `log_meal` RPC (row mapping in `lib/mealRows.ts`); meals from the old AsyncStorage key `nutrisnap.foodlog.v1` are uploaded once and removed. Food search: `app/food/search.tsx` + `app/food/[key].tsx` (serving picker), helpers in `lib/foods.ts` (`search_foods` RPC, recents, `favorite_foods`) and `lib/openFoodFacts.ts` (search only on request, rate-limited; keep the ODbL credit visible); picked foods go back to scan results via `lib/foodPick.ts`. Food data: `scripts/build-foods-seed.mjs` → `supabase/seed/foods_seed.sql` (run in the SQL Editor; Bangladeshi rows are unverified estimates), see `docs/food-database.md`. Type-check the function with `deno check` from a folder without `package.json`. Setup and deploy: `docs/meal-scan-setup.md`.
- Today tab (`app/(tabs)/index.tsx`, parts in `components/today/`): calorie ring (Skia, animated sweep gradient), nutrient bars, water (`lib/water.ts`, table `water_logs`, 250 ml glasses; Skia glass with a wave in `WaterGlass.tsx`), meals grouped by type with signed photo thumbnails (`lib/mealPhotos.ts`) and swipe-to-delete (gesture-handler `ReanimatedSwipeable`; `GestureHandlerRootView` wraps the app), date switcher limited to the 30 loaded days. Tapping a meal opens `app/meal/[id].tsx` (saves with the `update_meal` RPC). Insights are rule-based and pure in `lib/insights.ts` (country/diet-aware food suggestions; tests forbid judging words such as "bad" or "cheat"); the weekly summary is `app/weekly.tsx` + `lib/weekly.ts`. Everything is derived from the meal log at render time, so it updates live.
- Plan tab (`app/(tabs)/plan.tsx`, `lib/plans.ts`): Edge Function `supabase/functions/generate-plan` (Gemini, same `GEMINI_API_KEY`; optional `GEMINI_PLAN_MODEL`, `FREE_WEEKLY_PLANS` default 1, `FREE_SWAPS_PER_PLAN` default 10). It validates the JSON (`plan.ts`, pure, tested in `lib/__tests__/generatePlan.test.ts`), rebalances portions so each day is within ~5% of the targets, rejects allergy foods (with local-name synonyms), asks the model to fix what's left, and saves to `meal_plans` (users can only read/delete plans; usage is counted in service-role-only `plan_usage` so deleting a plan doesn't reset the limit). Deploy with `npx supabase functions deploy generate-plan --no-verify-jwt`.
- Progress tab (`app/(tabs)/progress.tsx`, `components/progress/`): weight log (`weight_logs`, one per day) and charts with react-native-gifted-charts, goal weight (`profiles.goal_weight_kg`, only sent once set), weekly averages and streak from `meals` totals (`lib/progressData.ts`), pure maths in `lib/progress.ts` (tested). A weigh-in more than 2 kg from the profile weight updates the profile and shows the target changes. Weigh-in reminders are local notifications (`lib/reminders.ts`, expo-notifications).
- Translations: `lib/i18n` (`I18nProvider`, `useI18n().t(key, vars)`), English in `en.ts`, Bangla in `bn.ts` (typed: every key needs a Bangla string; `lib/__tests__/i18n.test.ts` checks placeholders). Language switch in Settings; first launch follows the phone language. AI output, insights and some detail screens are English only.
- Design system: tokens in `constants/theme.ts` (`Colors.ts`/`Layout.ts` just re-export), motion settings in `constants/motion.ts`, animated building blocks in `components/ui/` (AnimatedPressable with haptics, AnimatedCard, AnimatedNumber, SkeletonLoader, Toast, AnimatedTabBar, Illustration, RefreshIndicator). Use Reanimated (UI thread) and `useMotion()` for every animation, so "Reduce Motion" turns movement into fades. Lottie files in `assets/lottie/` are generated by `scripts/build-lottie.mjs`. Font: Nunito (system font for Bangla). Colours pass WCAG AA, enforced by `lib/__tests__/contrast.test.ts`. moti is not used (it doesn't support Reanimated 4). Details and the low-end phone checklist: `docs/design-system.md`.
- Builds: EAS (`eas.json`: development / preview APK / production). App versions come from EAS (`appVersionSource: remote`). `.env` is not uploaded, so `EXPO_PUBLIC_*` values must be set as EAS environment variables. Setup: `docs/eas-build.md`.
- Database: schema lives in `supabase/migrations/*.sql` (RLS on every table: users only see their own rows; private `meal-photos` bucket with `<user id>/…` paths). Never change an applied migration; add a new file. The profile is cached on the phone and synced with `public.profiles` by `lib/profile.tsx` + `lib/profileSync.ts` (`decideSync` decides which copy wins; tested). `AuthProvider` must wrap `ProfileProvider`. Setup: `docs/database-setup.md`.
- Always style with the theme from `useTheme()` (`lib/useTheme.ts`) so light and dark mode both work; never hard-code colours in screens.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Motivation and reminders

- Motivation maths is pure in `lib/motivation.ts` (tests in `lib/__tests__/motivation.test.ts`); data and badge celebrations come from `lib/motivationData.tsx`. Read `docs/motivation.md` first: never reward eating less, no calorie-based badges or score, no red for normal eating, kind wording only (`kindWording.test.ts` enforces it).
- Reminders: planner `lib/reminderPlan.ts` (pure), side effects `lib/notify.ts`. The app entry is `index.ts`, which imports `lib/notify` before `expo-router/entry` so the Android background task and the tap listener exist when the app is started by a notification. Don't call `setNotificationHandler` anywhere else. Read `docs/reminders.md`.
- Water goes through `lib/water.ts` (a shared store per day; `addWater` uses the atomic `add_water_glass` RPC).

## AI coach (Peter)

- Edge Function `supabase/functions/coach-chat` with its own secret `GEMINI_COACH_API_KEY` (never reuse the scan key, never call Gemini from the app). `GOOGLE_PLACES_API_KEY` is optional and server-only. Personality and safety rules: `prompt.ts` (meant to be edited by the owner). Pure logic and tool validation: `coach.ts`; card types shared with the app: `cards.ts`; both tested from jest.
- **Tools that save, change or delete data never run on the server**: they return a proposal card and the app does the work only after the user taps Confirm (`lib/coachActions.ts`), then records it with `{mode:'resolve'}`. Keep it that way for new tools, validate arguments in `checkToolArgs`, and keep care mode (no numbers, no tools) intact.
- Location (nearby food) is used for one request and is never stored or logged. The chat UI is the Coach tab (`app/(tabs)/coach.tsx`, `components/coach/`). Voice input needs a dev build (`lib/voice.ts` hides the mic otherwise). Memory (`coach_memory`) is written only by the function after the user taps Remember; daily tips (`coach_tips`, one a day) must pass `isKindTip`. The coach is 18+ (Gemini API terms). The privacy policy source is `constants/privacyPolicy.ts`: update it when data handling changes, then run `node scripts/export-privacy-policy.mjs`. Live coach test: `scripts/coach-eval.mjs`. Read `docs/coach.md`.

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
