import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AuthScreen, FormError } from '@/components/auth/AuthScreen';
import { PasswordField } from '@/components/auth/PasswordField';
import { SocialButtons } from '@/components/auth/SocialButtons';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { signUpWithEmail } from '@/lib/auth';
import { friendlyAuthError, validateEmail, validateNewPassword } from '@/lib/authErrors';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

export default function SignUpScreen() {
  const { spacing } = useTheme();
  const { profile } = useProfile();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emailError = validateEmail(email);
  const passwordError = validateNewPassword(password);

  async function submit() {
    setShowErrors(true);
    if (emailError || passwordError) return;
    setBusy(true);
    setFormError(null);
    try {
      const { needsCode } = await signUpWithEmail(email, password);
      if (needsCode) router.push({ pathname: '/verify-email', params: { email: email.trim() } });
      // Otherwise the user is logged in and the app opens automatically.
    } catch (e) {
      setFormError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      title={profile ? `Save your plan, ${profile.name}` : 'Create your account'}
      subtitle="Create a free account to keep your targets safe and pick up where you left off on any phone.">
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
          textContentType="emailAddress"
          returnKeyType="next"
          error={showErrors ? emailError : null}
        />
        <PasswordField
          label="Password"
          isNew
          value={password}
          onChangeText={setPassword}
          placeholder="At least 8 characters"
          returnKeyType="go"
          onSubmitEditing={submit}
          error={showErrors ? passwordError : null}
        />
        <FormError message={formError} />
        <Button title={busy ? 'Creating account…' : 'Create account'} onPress={submit} disabled={busy} />
      </View>

      <SocialButtons disabled={busy} onError={setFormError} />

      <Pressable
        accessibilityRole="link"
        onPress={() => router.push('/sign-in')}
        style={{ alignItems: 'center', paddingVertical: spacing.sm }}>
        <ThemedText color="textMuted">
          Already have an account?{' '}
          <ThemedText color="primary" variant="bodyStrong">
            Log in
          </ThemedText>
        </ThemedText>
      </Pressable>

      <Pressable accessibilityRole="link" onPress={() => router.push('/privacy')} style={{ alignItems: 'center', paddingVertical: spacing.xs }}>
        <ThemedText variant="caption" color="textMuted">
          By signing up you agree to how we handle your data:{' '}
          <ThemedText variant="caption" color="primary">
            Privacy policy
          </ThemedText>
        </ThemedText>
      </Pressable>
    </AuthScreen>
  );
}
