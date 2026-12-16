# Reminders

Local reminders only: no push server and no push tokens. Everything is scheduled on the phone with
`expo-notifications`.

## How it works

| Piece | File |
| --- | --- |
| Settings types, defaults, the planner (pure, tested) | `lib/reminderPlan.ts`, `lib/__tests__/reminderPlan.test.ts` |
| Settings store: on the phone, plus Supabase `reminder_settings` (newest copy wins) | `lib/reminderSettings.ts` |
| Channels, action buttons, scheduling, taps, background task | `lib/notify.ts` (loaded first from `index.ts`) |
| Re-plans when the app opens or settings, language, meals or water change | `components/reminders/ReminderSync.tsx` |
| Permission explainer, shown once after onboarding | `components/reminders/ReminderIntro.tsx` |
| Reminders screen (Settings → Reminders, or the bell on Today) | `app/reminders.tsx` |

- **Rolling window.** iOS keeps at most 64 pending local notifications per app. The planner schedules the next 3 days, capped at 60 (room is left for the weigh-in reminder and a test reminder). Each reminder has a stable id (`nr_<kind>_<yyyymmddhhmm>`), so re-planning cancels only what changed and adds only what's missing.
- **Smart options.** Today's meal reminder is skipped once that meal is logged, and water reminders stop once today's water goal is reached. While the app is open, a reminder that no longer applies is also hidden by the notification handler.
- **Quiet hours.** By default these follow bedtime → wake-up. Nothing is scheduled inside them, except the optional wake-up reminder at the moment they end.
- **Messages.** These are friendly and varied (3–4 versions per kind, in English and Bangla: `notif.*` in `lib/i18n`). `lib/__tests__/kindWording.test.ts` fails if guilt or pressure words slip in.
- **Buttons.**
  - Water reminders have **Log a glass**. It adds a glass through `add_water_glass` (atomic, so it never overwrites a tap in the app) without opening the app.
  - Meal reminders have **Scan meal**, which opens Scan.
  - Tapping a reminder opens Scan for meals, and Today for water and sleep.
- **Android channels.** There are three: `meals`, `water` and `sleep` (plus `weigh-in`). People can change each channel's sound and importance in the phone's settings. After a channel is created, the app can only rename it.
- **Permission.** The app never asks on first launch. After onboarding, Today shows a short explanation sheet once, and only **Turn on reminders** triggers the system prompt. Android 13+ only shows the prompt after a channel exists, so the channels are created first.
- **No exact alarms.** `SCHEDULE_EXACT_ALARM` and `USE_EXACT_ALARM` are blocked in `app.json`. On Android 14+, exact alarms are denied by default, and Google Play restricts them to alarm and calendar apps. Reminders use normal scheduling instead, so Android can deliver them a few minutes late (more in battery saver or Doze). That's fine for nudges.

## Testing on a development build

Notification buttons, categories, channels and the background task need a **development build**. In Expo Go, notification support is limited, so don't judge reminders there.

### 1. Build and install

```sh
npx eas-cli login                                   # once
npx eas-cli build --profile development --platform ios
npx eas-cli build --profile development --platform android
```

- **iPhone:** register the device first with `npx eas-cli device:create`. On iOS 16+, also turn on Settings → Privacy & Security → Developer Mode. Install from the link or QR code EAS shows.
- **Android:** the development profile makes an APK. Open the link on the phone and install it, allowing installs from that source.

Rebuild whenever native settings change (packages, `app.json` plugins or permissions). Changes to JavaScript only need the dev server.

### 2. Run the app

```sh
npx expo start --dev-client
```

Open the NutriSnap dev build on the phone and pick the server (scan the QR code, or use the same Wi-Fi).

### 3. Checklist (both platforms)

1. **Permission flow.** Delete and reinstall the app, then finish onboarding and sign in. About 1.5 s after Today appears, the "Want a gentle nudge?" sheet should show. **Not now** closes it for good. **Turn on reminders** shows the system prompt.
2. **Test reminder.** Go to Settings → Reminders → **Send test reminder**, then lock the phone. It arrives in about 5 seconds.
   - Tap **Log a glass**. The app shouldn't open. Open it afterwards: Today's water went up by one.
   - Send another and tap the notification itself. The Reminders screen opens.
3. **App closed.** Swipe the app away from the app switcher, send a test reminder first (or wait for a real one), and repeat step 2. On Android this exercises the background task. On iOS it exercises the listener registered at launch.
4. **Real schedule.** Set a meal reminder 2–3 minutes from now.
   - It arrives with **Scan meal**, which opens the Scan tab.
   - Log that meal before the time comes and re-open the app. With "Skip a meal reminder if I've already logged it" on, it doesn't arrive.
5. **Water.** Set "Every 30 min" with a start time a few minutes from now. Add glasses up to your goal in the app; the rest of today's water reminders are dropped.
6. **Quiet hours.** Turn on Sleep, then set bedtime and wake-up around the current time. No reminders arrive inside that window. The wake-up reminder (if on) arrives as it ends.
7. **Language.** Switch to বাংলা in Settings and re-open Reminders. New reminders and button titles are in Bangla. The schedule is rebuilt automatically.
8. **Sign out.** All `nr_` reminders are cancelled.

#### iPhone notes

- With **Focus** or **Do Not Disturb** on, reminders arrive silently in Notification Center.
- To see the action button, long-press the notification (or swipe left → View).
- Notifications show as banners while the app is open (the handler allows it), unless they no longer apply.
- To reset the permission prompt, delete the app. iOS remembers your answer otherwise.

#### Android notes

- To see the action button, expand the notification (drag down on it).
- Check Settings → Apps → NutriSnap → Notifications. There should be three categories: Meal, Water and Sleep reminders (plus Weigh-in once used).
- If the system prompt never appeared, make sure you're on Android 13+ and that the app has created a channel (opening the Reminders screen does this).
- To reset the permission: Settings → Apps → NutriSnap → Storage → Clear data (or reinstall).
- Times can drift by a few minutes, more in battery saver. With the app swiped away, some phones (Xiaomi, Huawei, Oppo, Samsung "deep sleep") delay or drop alarms. If testers report missing reminders on those phones, ask them to set NutriSnap's battery use to "Unrestricted".
- To list what's scheduled, connect the phone and run `adb shell dumpsys alarm | grep -i nutrisnap`.

## Database

Migration `20261221090000_motivation_and_reminders.sql` adds:
- `reminder_settings` (one JSON document per user, RLS own row)
- `add_water_glass(date, delta)`

Until it runs, the app keeps reminder settings on the phone only, and water falls back to the old upsert.
