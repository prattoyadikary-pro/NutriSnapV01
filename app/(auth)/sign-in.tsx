import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AuthScreen, FormError } from '@/components/auth/AuthScreen';
import { PasswordField } from '@/components/auth/PasswordField';
import { OrDivider, SocialButtons } from '@/components/auth/SocialButtons';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { resendSignUpCode, signInWithEmail } from '@/lib/auth';
import { friendlyAuthError, validateEmail } from '@/lib/authErrors';
import { useTheme } from '@/lib/useTheme';

export default function SignInScreen() {
  const { spacing } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emailError = validateEmail(email);
  const passwordError = password ? null : 'Please enter your password.';

  async function submit() {
    setShowErrors(true);
    if (emailError || passwordError) return;
    setBusy(true);
    setFormError(null);
    try {
      await signInWithEmail(email, password);
    } catch (e) {
      // Signed up but never entered the code: send a new one and go to the code screen.
      if ((e as { code?: string }).code === 'email_not_confirmed') {
        try {
          await resendSignUpCode(email);
        } catch {
          // The code screen has its own "send again" button.
        }
        router.push({ pathname: '/verify-email', params: { email: email.trim() } });
      } else {
        setFormError(friendlyAuthError(e));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen title="Welcome back" subtitle="Log in to your NutriSnap account." hasHeader>
      <View style={{ gap: spacing.md }}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="name@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          returnKeyType="next"
          error={showErrors ? emailError : null}
        />
        <PasswordField
          label="Password"
          value={password}
          onChangeText={setPassword}
          returnKeyType="go"
          onSubmitEditing={submit}
          error={showErrors ? passwordError : null}
        />
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/forgot-password', params: { email: email.trim() } })}
          style={{ alignSelf: 'flex-end' }}
          hitSlop={8}>
          <ThemedText color="primary" variant="bodyStrong">
            Forgot password?
          </ThemedText>
        </Pressable>
        <FormError message={formError} />
        <Button title={busy ? 'Logging in…' : 'Log in'} onPress={submit} disabled={busy} />
      </View>

      <OrDivider />
      <SocialButtons disabled={busy} onError={setFormError} />
    </AuthScreen>
  );
}
