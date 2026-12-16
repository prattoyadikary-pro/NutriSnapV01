import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/useTheme';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Pass true when a native header is shown above (no top safe-area padding). */
  hasHeader?: boolean;
};

/** Shared shell for sign-in screens: scrollable, keyboard-aware, with a friendly header. */
export function AuthScreen({ title, subtitle, children, hasHeader }: Props) {
  const { colors, spacing } = useTheme();
  const { configured } = useAuth();

  return (
    <SafeAreaView
      edges={hasHeader ? ['bottom', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={hasHeader && Platform.OS === 'ios' ? 100 : 0}>
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled">
          <View style={{ gap: spacing.xs }}>
            <ThemedText variant="title">{title}</ThemedText>
            {subtitle ? <ThemedText color="textMuted">{subtitle}</ThemedText> : null}
          </View>

          {!configured ? (
            <Card tone="flat" style={{ borderColor: colors.warning, flexDirection: 'row', gap: spacing.sm }}>
              <Ionicons name="construct-outline" size={22} color={colors.warning} />
              <ThemedText color="textMuted" style={{ flex: 1 }}>
                Supabase isn't connected yet. Add your project URL and publishable key to the .env file, then
                restart the dev server. See docs/supabase-setup.md.
              </ThemedText>
            </Card>
          ) : null}

          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Red error line used under forms. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <ThemedText color="danger" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
      {message}
    </ThemedText>
  );
}
