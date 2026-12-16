import { Link } from 'expo-router';
import { View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

export default function NotFoundScreen() {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.md,
        padding: spacing.lg,
        backgroundColor: colors.background,
      }}>
      <ThemedText variant="heading">This screen doesn’t exist.</ThemedText>
      <Link href="/">
        <ThemedText color="primary" variant="bodyStrong">
          Go to Today
        </ThemedText>
      </Link>
    </View>
  );
}
