import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthProvider, useAuth } from '@/lib/auth';
import { FoodLogProvider } from '@/lib/foodLog';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { ProfileProvider, useProfile } from '@/lib/profile';
import { ToastProvider } from '@/components/ui/Toast';
import { CelebrationHost } from '@/components/motivation/CelebrationHost';
import { ReminderSync } from '@/components/reminders/ReminderSync';
import { MotivationProvider } from '@/lib/motivationData';
import { useTheme } from '@/lib/useTheme';

// Keep the splash screen up until we know which part of the app to show.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Rounded brand font. If loading fails, the system font is used (nothing breaks).
  const [fontsLoaded, fontError] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  if (!fontsLoaded && !fontError) return null;
  return (
    // Gesture root: needed for swipe-to-delete on the Today tab.
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Auth wraps Profile: the profile syncs with Supabase for whoever is logged in. */}
      <I18nProvider>
      <AuthProvider>
        <ProfileProvider>
          <FoodLogProvider>
            <MotivationProvider>
              <ToastProvider>
                <RootNavigator />
              </ToastProvider>
            </MotivationProvider>
          </FoodLogProvider>
        </ProfileProvider>
      </AuthProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const { t } = useI18n();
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
  // Each guard names where to go instead. Without that, a fresh install (no profile yet) opened the
  // first open screen, the privacy page, because the start route "/" lives in the blocked (tabs).
  const onboarded = profile !== null;
  const signedIn = session !== null && !recovering;

  return (
    <ThemeProvider value={navTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={onboarded && signedIn} redirectTo={{ name: onboarded ? '(auth)' : 'onboarding' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="scan-camera" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="food" options={{ presentation: 'modal' }} />
          <Stack.Screen name="meal/[id]" options={{ headerShown: true, title: 'Edit meal', headerBackTitle: 'Today' }} />
          <Stack.Screen name="weekly" options={{ headerShown: true, title: 'This week', headerBackTitle: 'Today' }} />
          <Stack.Screen name="achievements" options={{ headerShown: true, title: t('screen.achievements'), headerBackTitle: t('common.back') }} />
          <Stack.Screen name="recap" options={{ headerShown: true, title: t('screen.recap'), headerBackTitle: t('common.back') }} />
          <Stack.Screen name="reminders" options={{ headerShown: true, title: t('screen.reminders'), headerBackTitle: t('common.back') }} />
          <Stack.Screen name="coach-memory" options={{ headerShown: true, title: t('screen.memory'), headerBackTitle: t('common.back') }} />
        </Stack.Protected>
        <Stack.Protected guard={onboarded && !signedIn} redirectTo={{ name: onboarded ? '(tabs)' : 'onboarding' }}>
          <Stack.Screen name="(auth)" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded} redirectTo={{ name: signedIn ? '(tabs)' : '(auth)' }}>
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        {/* Readable signed in or not (linked from sign-in and Settings). */}
        <Stack.Screen name="privacy" options={{ headerShown: true, title: t('screen.privacy'), headerBackTitle: t('common.back') }} />
        <Stack.Screen name="+not-found" options={{ headerShown: true, title: 'Not found' }} />
      </Stack>
      {onboarded && signedIn ? (
        <>
          <ReminderSync />
          <CelebrationHost />
        </>
      ) : null}
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
