import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { FoodLogProvider } from '@/lib/foodLog';
import { ProfileProvider, useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

// Keep the splash screen up until we know which part of the app to show.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    // Auth wraps Profile: the profile syncs with Supabase for whoever is logged in.
    <AuthProvider>
      <ProfileProvider>
        <FoodLogProvider>
          <RootNavigator />
        </FoodLogProvider>
      </ProfileProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const { profile, loading: profileLoading, blocking: profileBlocking } = useProfile();
  const { session, loading: authLoading, recovering } = useAuth();
  const base = isDark ? DarkTheme : DefaultTheme;
  const loading = profileLoading || authLoading || profileBlocking;

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  // Feed our palette into the navigation theme so headers, tab bars and
  // screen backgrounds all match.
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };

  // 1) No profile → onboarding (try the calculator first)
  // 2) Profile but not logged in → create account / log in
  // 3) Both → the app. Holding on step 2 while a password reset finishes.
  const onboarded = profile !== null;
  const signedIn = session !== null && !recovering;

  return (
    <ThemeProvider value={navTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={onboarded && signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="scan-camera" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="food" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={onboarded && !signedIn}>
          <Stack.Screen name="(auth)" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Screen name="+not-found" options={{ headerShown: true, title: 'Not found' }} />
      </Stack>
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
