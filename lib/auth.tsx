import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { isSupabaseConfigured, requireSupabase, supabase } from '@/lib/supabase';

// Closes the in-app browser if the app was reopened by the OAuth redirect.
WebBrowser.maybeCompleteAuthSession();

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  configured: boolean;
  /** True while a password reset is being finished, so the app doesn't jump away mid-way. */
  recovering: boolean;
  setRecovering: (value: boolean) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    // Restore the saved session (keeps users logged in between launches).
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo(
    () => ({ session, loading, configured: isSupabaseConfigured, recovering, setRecovering }),
    [session, loading, recovering],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Thrown when the user closes the Google/Apple sheet. Screens ignore it. */
export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in cancelled');
  }
}

// ---------- Email and password ----------

export async function signInWithEmail(email: string, password: string) {
  const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

/** Returns whether the user must confirm their email with a code before logging in. */
export async function signUpWithEmail(email: string, password: string): Promise<{ needsCode: boolean }> {
  const { data, error } = await requireSupabase().auth.signUp({ email: email.trim(), password });
  if (error) throw error;
  // When email confirmation is on and the address is already registered, Supabase returns
  // a user with no identities instead of an error (to avoid revealing who has an account).
  if (data.user && data.user.identities?.length === 0) {
    throw Object.assign(new Error('User already registered'), { code: 'user_already_exists' });
  }
  return { needsCode: !data.session };
}

export async function verifyEmailCode(email: string, code: string) {
  const { error } = await requireSupabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw error;
}

export async function resendSignUpCode(email: string) {
  const { error } = await requireSupabase().auth.resend({ type: 'signup', email: email.trim() });
  if (error) throw error;
}

// ---------- Forgot password (code by email) ----------

export async function sendPasswordResetCode(email: string) {
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim());
  if (error) throw error;
}

/** Checks the reset code from the email. On success the user is logged in; then call updatePassword. */
export async function verifyResetCode(email: string, code: string) {
  const { error } = await requireSupabase().auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: 'recovery',
  });
  if (error) throw error;
}

export async function updatePassword(newPassword: string) {
  const { error } = await requireSupabase().auth.updateUser({ password: newPassword });
  if (error) throw error;
}

// ---------- Google (browser sign-in, works in Expo Go) ----------

export async function signInWithGoogle() {
  const client = requireSupabase();
  // exp://…/--/auth/callback in Expo Go, nutrisnap://auth/callback in the real app.
  const redirectTo = Linking.createURL('auth/callback');

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') throw new SignInCancelled();

  const { queryParams } = Linking.parse(result.url);
  const errorDescription = queryParams?.error_description;
  if (typeof errorDescription === 'string') throw new Error(errorDescription);

  const code = queryParams?.code;
  if (typeof code !== 'string') throw new Error('Google sign-in did not return a code.');
  const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
}

// ---------- Apple (native, iPhone only) ----------

export async function isAppleSignInAvailable(): Promise<boolean> {
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function signInWithApple() {
  const client = requireSupabase();
  // Apple gets a hashed nonce; Supabase gets the raw one and checks they match.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple sign-in did not return a token.');

  const { error } = await client.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) throw error;

  // Apple only shares the name the first time, so save it now.
  const { givenName, familyName } = credential.fullName ?? {};
  if (givenName || familyName) {
    await client.auth.updateUser({
      data: {
        full_name: [givenName, familyName].filter(Boolean).join(' '),
        given_name: givenName ?? undefined,
        family_name: familyName ?? undefined,
      },
    });
  }
}

// ---------- Log out and delete account ----------

/** `local` only forgets the session on this phone (used after the account is deleted). */
export async function signOut(scope: 'global' | 'local' = 'global') {
  const { error } = await requireSupabase().auth.signOut({ scope });
  if (error) throw error;
}

/**
 * Permanently deletes the user's account on the server (Edge Function "delete-account",
 * see supabase/functions/delete-account). Call signOut('local') afterwards.
 */
export async function deleteAccountOnServer() {
  const { error } = await requireSupabase().functions.invoke('delete-account', { method: 'POST' });
  if (error) throw error;
}
