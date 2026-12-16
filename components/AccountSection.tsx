import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { deleteAccountOnServer, signOut, useAuth } from '@/lib/auth';
import { friendlyAuthError } from '@/lib/authErrors';
import { useFoodLog } from '@/lib/foodLog';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

/** Settings section: who is logged in, Log out, Delete my account. */
export function AccountSection() {
  const { colors, spacing } = useTheme();
  const { session } = useAuth();
  const { resetProfile } = useProfile();
  const { clearLog } = useFoodLog();
  const [busy, setBusy] = useState<'logout' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const email = session?.user.email;
  const provider = session?.user.app_metadata?.provider;

  function confirmLogOut() {
    Alert.alert('Log out?', 'Your profile stays on this phone. You can log back in any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', onPress: logOut },
    ]);
  }

  async function logOut() {
    setBusy('logout');
    setError(null);
    try {
      await signOut();
    } catch (e) {
      // Even if the server can't be reached, forget the session on this phone.
      await signOut('local').catch(() => setError(friendlyAuthError(e)));
    } finally {
      setBusy(null);
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your NutriSnap account and removes your profile and meal log from this phone. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete account', style: 'destructive', onPress: deleteAccount },
      ],
    );
  }

  async function deleteAccount() {
    setBusy('delete');
    setError(null);
    try {
      await deleteAccountOnServer();
      // Clear local data first so the app goes straight back to the start.
      await clearLog();
      await resetProfile();
      await signOut('local');
    } catch (e) {
      const message = friendlyAuthError(e);
      setError(
        message === 'Something went wrong. Please try again.'
          ? "We couldn't delete your account right now. Please try again, or contact support if it keeps happening."
          : message,
      );
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: spacing.md }}>
      <ThemedText variant="heading" style={{ marginTop: spacing.md }}>
        Account
      </ThemedText>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Ionicons name="person-circle-outline" size={32} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <ThemedText variant="caption" color="textMuted">
            Logged in{provider === 'google' ? ' with Google' : provider === 'apple' ? ' with Apple' : ''} as
          </ThemedText>
          <ThemedText numberOfLines={1}>{email ?? 'your account'}</ThemedText>
        </View>
      </Card>

      {error ? (
        <ThemedText color="danger" style={{ textAlign: 'center' }}>
          {error}
        </ThemedText>
      ) : null}

      <Button
        title={busy === 'logout' ? 'Logging out…' : 'Log out'}
        variant="secondary"
        icon="log-out-outline"
        onPress={confirmLogOut}
        disabled={busy !== null}
      />
      <Pressable
        accessibilityRole="button"
        onPress={confirmDelete}
        disabled={busy !== null}
        style={{ alignItems: 'center', padding: spacing.sm, opacity: busy ? 0.5 : 1 }}>
        <ThemedText color="danger" variant="bodyStrong">
          {busy === 'delete' ? 'Deleting account…' : 'Delete my account'}
        </ThemedText>
      </Pressable>
    </View>
  );
}
