import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

/**
 * Supabase client. Values come from .env (see .env.example and docs/supabase-setup.md).
 * EXPO_PUBLIC_ variables are bundled into the app, so only the *publishable* key may go here,
 * never the secret / service-role key.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export const isSupabaseConfigured = url.startsWith('https://') && publishableKey.length > 0;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, publishableKey, {
      auth: {
        // Keeps the user logged in between app launches.
        ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        // PKCE: OAuth redirects carry a one-time code instead of tokens.
        flowType: 'pkce',
      },
    })
  : null;

// Only refresh tokens while the app is in the foreground (registered once).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export type EnabledProviders = { google: boolean; apple: boolean };

/**
 * Ask Supabase which social logins are switched on (public endpoint, no login needed),
 * so the app never shows a button that would fail with "provider is not enabled".
 */
export async function fetchEnabledProviders(): Promise<EnabledProviders> {
  if (!isSupabaseConfigured) return { google: false, apple: false };
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: publishableKey } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { external?: Record<string, boolean> };
    return { google: json.external?.google === true, apple: json.external?.apple === true };
  } catch {
    // If we can't tell (e.g. offline), show the buttons; any error is explained on tap.
    return { google: true, apple: true };
  }
}

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not set up yet. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env and restart the dev server.',
    );
  }
  return supabase;
}
