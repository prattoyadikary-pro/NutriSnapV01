import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { isAppleSignInAvailable, SignInCancelled, signInWithApple, signInWithGoogle } from '@/lib/auth';
import { friendlyAuthError } from '@/lib/authErrors';
import { fetchEnabledProviders, type EnabledProviders } from '@/lib/supabase';
import { useTheme } from '@/lib/useTheme';

type Props = {
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onError: (message: string | null) => void;
};

/** "Continue with Google" and, on iPhone, Apple's own "Sign in with Apple" button. */
export function SocialButtons({ disabled, onBusyChange, onError }: Props) {
  const { colors, radius, spacing, isDark } = useTheme();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [enabled, setEnabled] = useState<EnabledProviders>({ google: false, apple: false });
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);

  useEffect(() => {
    let active = true;
    // Only show buttons for sign-in methods switched on in Supabase.
    fetchEnabledProviders().then((p) => active && setEnabled(p));
    if (Platform.OS === 'ios') isAppleSignInAvailable().then((a) => active && setAppleAvailable(a));
    return () => {
      active = false;
    };
  }, []);

  const showApple = appleAvailable && enabled.apple;
  const showGoogle = enabled.google;

  async function run(provider: 'google' | 'apple') {
    setBusy(provider);
    onBusyChange?.(true);
    onError(null);
    try {
      await (provider === 'google' ? signInWithGoogle() : signInWithApple());
      // Success: the session change moves the app on.
    } catch (e) {
      if (!(e instanceof SignInCancelled)) onError(friendlyAuthError(e));
    } finally {
      setBusy(null);
      onBusyChange?.(false);
    }
  }

  const isDisabled = disabled || busy !== null;
  if (!showApple && !showGoogle) return null;

  return (
    <View style={{ gap: spacing.sm }}>
      <OrDivider />
      {showApple ? (
        <View pointerEvents={isDisabled ? 'none' : 'auto'} style={{ opacity: isDisabled ? 0.6 : 1 }}>
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              isDark
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={radius.pill}
            style={{ height: 52 }}
            onPress={() => run('apple')}
          />
        </View>
      ) : null}

      {showGoogle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          disabled={isDisabled}
          onPress={() => run('google')}
          style={({ pressed }) => ({
            minHeight: 52,
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.xs,
            opacity: isDisabled ? 0.6 : 1,
          })}>
          <Ionicons name="logo-google" size={20} color={colors.text} />
          <ThemedText variant="bodyStrong">{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** "or" divider between email and social sign-in. */
export function OrDivider() {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      <ThemedText variant="caption" color="textSubtle">
        or
      </ThemedText>
      <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
    </View>
  );
}
