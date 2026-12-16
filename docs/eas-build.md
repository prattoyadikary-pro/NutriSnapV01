# Building NutriSnap with EAS (Windows)

All commands run in PowerShell from `C:\Users\User\NutriSnap`. EAS builds run in Expo's cloud, so you don't need Android Studio or a Mac.

## 1. EAS CLI and project

```powershell
npm install -g eas-cli        # or use: npx eas-cli@latest <command>
eas login                     # skip if `eas whoami` already shows your account
eas init                      # links the app to an Expo project and adds its projectId to app.json
```

`eas.json` (already in the repo) has three profiles:

| Profile | What it makes | Use it for |
|---|---|---|
| `development` | Debug build with the dev menu (needs `npx expo install expo-dev-client` first) | Testing native code changes on your phone |
| `preview` | Android APK / iOS ad-hoc build, installable directly | Sharing with testers |
| `production` | Android App Bundle (.aab) / iOS App Store build, version numbers go up automatically | Play Store and TestFlight / App Store |

## 2. Supabase settings for cloud builds

`.env` is never uploaded (it's in `.gitignore`), so give EAS the two public values. Only the **publishable** key, never the secret key:

```powershell
eas env:create --environment preview --environment production --name EXPO_PUBLIC_SUPABASE_URL --value "https://YOUR-REF.supabase.co" --visibility plaintext
eas env:create --environment preview --environment production --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "sb_publishable_..." --visibility plaintext
```

(Copy both values from your `.env`.)

Also in Supabase → Authentication → URL Configuration → Redirect URLs, keep `nutrisnap://**` so Google sign-in returns to the installed app.

## 3. Android preview APK

```powershell
eas build --platform android --profile preview
```

- The first time, answer **Yes** to "Generate a new Android Keystore?" (EAS stores it safely; don't lose access to your Expo account).
- When it finishes (about 10–20 minutes), you get a link and a QR code. Open it on an Android phone, download the APK and allow "Install unknown apps" for your browser.
- Share the same link with testers. Build page: https://expo.dev → your project → Builds.

## 4. iOS build to TestFlight

### In App Store Connect (once, after your Apple Developer account is active)

1. https://appstoreconnect.apple.com → **Apps** → **+** → **New App**.
2. Platform **iOS**, Name **NutriSnap** (must be unique on the App Store; add a word if it's taken), Primary language **English (U.S.)** or **English (U.K.)**, Bundle ID **com.nutrisnap.app** (if it isn't in the list, EAS registers it during the first build; come back after step 4 below), SKU e.g. `nutrisnap-ios`, User access **Full access**.
3. **App Information**: category Health & Fitness; content rights; age rating questionnaire (no objectionable content; answer "Medical/treatment information: infrequent/mild" because of nutrition guidance).
4. **App Privacy**: add a privacy policy URL and declare data collected: contact info (email, for sign-in), health & fitness (weight, nutrition), photos (meal photos), user ID. All linked to the user, none used for tracking.
5. **Sign in with Apple** is used, so App Review needs a demo account: create a test email/password account in the app and add it under App Review Information.
6. **TestFlight** → **Internal Testing** → create a group and add yourself (and up to 100 team members). External testers need a short Beta App Review.

### Build and submit

```powershell
eas build --platform ios --profile production
```

- Log in with your Apple ID when asked and let EAS create the certificates, provisioning profile and bundle ID (answer Yes).
- Two-factor code: type it into the prompt yourself.

```powershell
eas submit --platform ios --latest
```

- EAS asks for (or creates) an **App Store Connect API key**: let it create one.
- After upload, Apple processes the build (5–30 minutes). It then appears under TestFlight. Answer the export-compliance question if asked (the app is set to "no non-exempt encryption", so it usually isn't).
- Install the **TestFlight** app on your iPhone and accept the invite.

## 5. Before the store release

- Set `FREE_DAILY_SCANS` back to **5** (`npx supabase secrets set FREE_DAILY_SCANS=5 --project-ref sgsoeeapwlurermojzxs`), and `FREE_WEEKLY_PLANS` to **1** if you raised it.
- Replace the placeholder icon and splash images (sizes in the release checklist).
- Bump `version` in `app.json` for each store release (build numbers go up automatically).
