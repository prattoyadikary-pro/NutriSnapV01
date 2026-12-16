import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthScreen, FormError } from '@/components/auth/AuthScreen';
import { PasswordField } from '@/components/auth/PasswordField';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { sendPasswordResetCode, updatePassword, useAuth, verifyResetCode } from '@/lib/auth';
import { friendlyAuthError, validateCode, validateEmail, validateNewPassword } from '@/lib/authErrors';
import { useTheme } from '@/lib/useTheme';

/**
 * Two steps: 1) enter email → we email a code; 2) enter code + new password.
 * Checking the code logs the user in, so `recovering` holds the app on this
 * screen until the new password is saved.
 */
export default function ForgotPasswordScreen() {
  const { spacing } = useTheme();
  const { setRecovering } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();

  const [email, setEmail] = useState(params.email ?? '');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [codeVerified, setCodeVerified] = useState(false);
  const [password, setPassword] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emailError = validateEmail(email);
  const codeError = codeVerified ? null : validateCode(code);
  const passwordError = validateNewPassword(password);

  async function sendCode() {
    setShowErrors(true);
    if (emailError) return;
    setBusy(true);
    setFormError(null);
    try {
      await sendPasswordResetCode(email);
      setCodeSent(true);
      setShowErrors(false);
    } catch (e) {
      setFormError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    setShowErrors(true);
    if (codeError || passwordError) return;
    setBusy(true);
    setFormError(null);
    setRecovering(true);
    try {
      if (!codeVerified) {
        await verifyResetCode(email, code);
        setCodeVerified(true);
      }
      await updatePassword(password);
      // Done: release the hold and the app opens, logged in with the new password.
      setRecovering(false);
    } catch (e) {
      setFormError(friendlyAuthError(e));
      setBusy(false);
      // If the code was never accepted there is no session, so nothing to hold.
      if (!codeVerified) setRecovering(false);
    }
  }

  if (!codeSent) {
    return (
      <AuthScreen
        title="Forgot your password?"
        subtitle="Enter your email and we'll send you a code to choose a new one."
        hasHeader>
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
            returnKeyType="send"
            onSubmitEditing={sendCode}
            error={showErrors ? emailError : null}
          />
          <FormError message={formError} />
          <Button title={busy ? 'Sending…' : 'Send code'} onPress={sendCode} disabled={busy} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Choose a new password"
      subtitle={`If ${email.trim()} has a NutriSnap account, we've emailed it a 6-digit code.`}
      hasHeader>
      <View style={{ gap: spacing.md }}>
        {!codeVerified ? (
          <TextField
            label="Code from the email"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
            placeholder="123456"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
            error={showErrors ? codeError : null}
          />
        ) : (
          <ThemedText color="primary">Code accepted. Now choose your new password.</ThemedText>
        )}
        <PasswordField
          label="New password"
          isNew
          value={password}
          onChangeText={setPassword}
          placeholder="At least 8 characters"
          returnKeyType="go"
          onSubmitEditing={savePassword}
          error={showErrors ? passwordError : null}
        />
        <FormError message={formError} />
        <Button title={busy ? 'Saving…' : 'Save new password'} onPress={savePassword} disabled={busy} />
        {!codeVerified ? (
          <Button title="Send a new code" variant="secondary" onPress={sendCode} disabled={busy} />
        ) : null}
      </View>
    </AuthScreen>
  );
}
