# Connecting NutriSnap to Supabase

Do these steps in order. Steps 1–4 make email login work. Step 5 (Google), step 6 (Apple) and
step 7 (Delete account) can be done one at a time afterwards.

"Your project ref" below means the random ID in your project URL,
e.g. `abcdefghijklmnop` in `https://abcdefghijklmnop.supabase.co`.

---

## 1. Copy two values into `.env`

1. Open https://supabase.com/dashboard and click your project.
2. Click the **Connect** button at the top of the page.
3. Choose **Mobile frameworks** → **Expo React Native**. You'll see two values:
   - **Project URL** (`https://<your project ref>.supabase.co`)
   - **Publishable key** (starts with `sb_publishable_`)

   (They are also under **Project Settings → Data API** (URL) and **Project Settings → API Keys** (publishable key).)
4. Open `C:\Users\User\NutriSnap\.env` (already created, empty) and fill it in:

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<your project ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

> ⚠️ Only the **publishable** key goes in the app. Never put the **secret** key (`sb_secret_...`)
> or the legacy **service_role** key in `.env`: anything starting with `EXPO_PUBLIC_` is built
> into the app where anyone could read it.

`.env` is listed in `.gitignore`, so it will never be committed. `.env.example` (committed) shows
the format with placeholder values.

5. **Restart the dev server** (stop it and run `npx expo start --tunnel` again). Expo only reads
   `.env` when it starts.

## 2. Email and password settings

**Authentication → Sign In / Providers → Email**

- **Enable Email provider**: on
- **Confirm email**: on (recommended; new users confirm with a 6-digit code)
- **Minimum password length**: `8` (the app asks for 8+ characters with letters and numbers)
- Save.

## 3. Make the emails send a 6-digit code

The app asks people to type a code from the email. This works reliably in Expo Go and on any
phone, unlike email links. The default emails only contain a link, so add the code:

**Authentication → Emails → Templates**

**Confirm signup**: replace the body with:

```html
<h2>Welcome to NutriSnap!</h2>
<p>Your confirmation code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>Enter this code in the app to finish creating your account.</p>
```

**Reset password**: replace the body with:

```html
<h2>Reset your NutriSnap password</h2>
<p>Your code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>Enter this code in the app to choose a new password. If you didn't ask for this, you can ignore this email.</p>
```

Save each template.

> 📮 **Email limits:** Supabase's built-in email service is only for testing. It sends just a
> few emails an hour, and only to addresses of people in your Supabase team. Test with your own
> email. Before launch, set up your own email provider (e.g. Resend, Postmark or Amazon SES) under
> **Authentication → Emails → SMTP Settings**.

## 4. Allowed redirect URLs (needed for Google)

**Authentication → URL Configuration → Redirect URLs → Add URL**, add both:

```
nutrisnap://**
exp://**
```

- `nutrisnap://**` is the real app.
- `exp://**` is Expo Go during development.

Leave **Site URL** as it is.

Now test: restart the dev server and open the app. After onboarding you should be able to create
an account, get the code by email, and log in. Logging out and in, and "Forgot password?", should
also work.

---

## 5. Continue with Google

You need a free Google Cloud account.

### 5a. Google Cloud Console

1. Go to https://console.cloud.google.com and create a project (top bar → project picker →
   **New project**), e.g. "NutriSnap".
2. Open **Google Auth Platform** (search for it in the top search bar). If asked, click
   **Get started**, then fill in:
   - **App name**: NutriSnap
   - **User support email**: your email
   - **Audience**: **External**
   - **Contact information**: your email
   - Agree and click **Create**.
3. **Audience** (left menu): while the app is in "Testing", only listed **test users** can log in.
   Click **Add users** and add the Google accounts you'll test with. (Publish the app here before
   launch.)
4. **Data Access** (left menu) → **Add or remove scopes**: tick `openid`, `.../auth/userinfo.email`
   and `.../auth/userinfo.profile`. Save.
5. **Clients** (left menu) → **Create client**:
   - **Application type**: **Web application**
   - **Name**: NutriSnap Supabase
   - **Authorized redirect URIs** → **Add URI**:
     `https://<your project ref>.supabase.co/auth/v1/callback`
     (the exact value is shown as **Callback URL** on the Supabase Google provider page, step 5b)
   - Click **Create**. Copy the **Client ID** and **Client secret**.

### 5b. Supabase

**Authentication → Sign In / Providers → Google**

- **Enable Sign in with Google**: on
- **Client IDs**: paste the Client ID
- **Client Secret (for OAuth)**: paste the Client secret
- Save.

Test: tap **Continue with Google** in the app. A Google sign-in sheet opens, and after you choose
your account you're logged in.

> The app uses Google's web sign-in in an in-app browser sheet. It works in Expo Go and in the
> real app, so you don't need separate iOS or Android client IDs.

---

## 6. Sign in with Apple

Apple's rules require Sign in with Apple on iPhone when an app offers Google login. The Apple
button only appears on iPhone (Android doesn't need it).

### 6a. Testing in Expo Go (no paid Apple account needed)

**Authentication → Sign In / Providers → Apple**

- **Enable Sign in with Apple**: on
- **Client IDs**: `host.exp.Exponent`
  (This is Expo Go's app ID. While testing in Expo Go, Apple issues the login for Expo Go.)
- Leave the **Secret Key (for OAuth)** fields empty. The app uses Apple's native sign-in, which
  doesn't need them.
- Save.

Test on your iPhone: tap the black **Continue with Apple** button.

### 6b. The real app (when you build for the App Store)

You need a paid **Apple Developer Program** membership ($99/year).

1. https://developer.apple.com/account → **Certificates, Identifiers & Profiles** →
   **Identifiers** → **+** → **App IDs** → **App** → Continue.
   - **Bundle ID** (Explicit): `com.nutrisnap.app`
   - Under **Capabilities**, tick **Sign in with Apple**. Continue → Register.
2. In Supabase (**Providers → Apple → Client IDs**), list both, separated by a comma:
   `com.nutrisnap.app,host.exp.Exponent`
3. The app is already configured (`ios.usesAppleSignIn` in `app.json`). EAS Build adds the
   capability automatically.

> ⚠️ **Before App Store submission:** Apple also requires that when a user who signed in with
> Apple deletes their account, the app **revokes their Apple token**. That needs an Apple
> "Sign in with Apple" key (.p8) on the server, and isn't built yet. It's on the to-do list for
> before launch.

---

> Also run the database migrations: see [database-setup.md](database-setup.md).

## 7. Delete my account (Edge Function)

Deleting a user needs the project's secret key, which must never be in the app. So the app calls
a small server function that checks who is asking and deletes only that user. The code is in
`supabase/functions/delete-account/index.ts`.

1. Supabase dashboard → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name it exactly: `delete-account`
3. Delete the example code, paste the whole contents of
   `supabase/functions/delete-account/index.ts`, and click **Deploy function**.
4. Open the function → **Details** (or **Settings**) and turn **off** "Verify JWT" / "Enforce JWT
   verification". The function checks the user's login itself (`auth.getUser`), and the built-in
   check doesn't work with Supabase's newer signing keys. Save.

Nothing else is needed: Supabase gives the function its URL and secret key automatically.

Test: create a throwaway account in the app → **Settings → Delete my account**. The app should go
back to the start, and the user should disappear from **Authentication → Users**.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Supabase isn't connected yet" banner | `.env` is empty or the dev server wasn't restarted after editing it. |
| No email arrives | Check spam. With the built-in email service, only your team's addresses get emails, and only a few per hour (see step 3). |
| The email has a link but no code | The template in step 3 is missing `{{ .Token }}`. |
| Google: "redirect_uri_mismatch" | The redirect URI in Google Cloud (5a, step 5) must exactly match Supabase's Callback URL. |
| Google: "Access blocked" / "not a test user" | Add your Google account under Google Auth Platform → Audience → Test users. |
| Google opens, then returns an error about the redirect | Add `exp://**` and `nutrisnap://**` under URL Configuration (step 4). |
| Apple: "Unacceptable audience" | Add `host.exp.Exponent` (Expo Go) or `com.nutrisnap.app` (real app) to Apple Client IDs. |
| Delete account fails | Check that the function is named `delete-account`, is deployed, and has JWT verification turned off (step 7). Logs: Edge Functions → delete-account → Logs. |
