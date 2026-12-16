import { View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useI18n } from '@/lib/i18n';
import type { Weekday } from '@/lib/reminderPlan';
import { useTheme } from '@/lib/useTheme';

/** Monday first, matching the Monday–Sunday weeks used for streaks and the recap. */
const ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/** Seven round toggles for the days a reminder repeats on. */
export function DayChips({ days, onChange, disabled }: { days: Weekday[]; onChange: (d: Weekday[]) => void; disabled?: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={t('reminders.days')} style={{ flexDirection: 'row', justifyContent: 'space-between', opacity: disabled ? 0.4 : 1 }}>
      {ORDER.map((d) => {
        const on = days.includes(d);
        return (
          <AnimatedPressable
            key={d}
            haptic="selection"
            disabled={disabled}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={t(`weekdayLong.${d}` as never)}
            onPress={() => onChange(on ? days.filter((x) => x !== d) : [...days, d].sort())}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? colors.primary : colors.surfaceMuted,
              borderWidth: 1,
              borderColor: on ? colors.primary : colors.border,
            }}>
            <ThemedText variant="label" style={{ color: on ? colors.onPrimary : colors.textMuted }}>
              {t(`weekday.${d}` as never)}
            </ThemedText>
          </AnimatedPressable>
        );
      })}
    </View>
  );
}
