import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AuthScreen, FormError } from '@/components/auth/AuthScreen';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { resendSignUpCode, verifyEmailCode } from '@/lib/auth';
import { friendlyAuthError, validateCode } from '@/lib/authErrors';
import { useTheme } from '@/lib/useTheme';

export default function VerifyEmailScreen() {
  const { spacing } = useTheme();
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const codeError = validateCode(code);

  async function submit() {
    setShowErrors(true);
    if (codeError) return;
    setBusy(true);
    setFormError(null);
    try {
      await verifyEmailCode(email, code);
      // Logged in: the app opens automatically.
    } catch (e) {
      setFormError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setFormError(null);
    setNotice(null);
    try {
      await resendSignUpCode(email);
      setNotice('We sent a new code. It can take a minute to arrive.');
    } catch (e) {
      setFormError(friendlyAuthError(e));
    }
  }

  return (
    <AuthScreen
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${email}. Enter it below to confirm your account.`}
      hasHeader>
      <View style={{ gap: spacing.md }}>
        <TextField
          autoFocus
          large
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
          placeholder="123456"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={10}
          returnKeyType="go"
          onSubmitEditing={submit}
          error={showErrors ? codeError : null}
          accessibilityLabel="Confirmation code"
        />
        <FormError message={formError} />
        {notice ? (
          <ThemedText color="primary" style={{ textAlign: 'center' }}>
            {notice}
          </ThemedText>
        ) : null}
        <Button title={busy ? 'Checking…' : 'Confirm'} onPress={submit} disabled={busy} />
        <Pressable accessibilityRole="button" onPress={resend} style={{ alignItems: 'center', padding: spacing.sm }}>
          <ThemedText color="textMuted">
            Didn’t get it? Check your spam folder or{' '}
            <ThemedText color="primary" variant="bodyStrong">
              send it again
            </ThemedText>
          </ThemedText>
        </Pressable>
      </View>
    </AuthScreen>
  );
}
