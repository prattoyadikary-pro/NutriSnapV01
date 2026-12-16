import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

/** Round bell button that opens Reminders. */
export function RemindersButton() {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('reminders.bellA11y')}
      hitSlop={8}
      onPress={() => router.push('/reminders')}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      })}>
      <Ionicons name="notifications-outline" size={22} color={colors.text} />
    </Pressable>
  );
}
