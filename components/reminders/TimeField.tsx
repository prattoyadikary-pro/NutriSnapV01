import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Platform, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { useLang } from '@/lib/i18n';
import { fromDate, toDate, type Minutes } from '@/lib/reminderPlan';
import { useTheme } from '@/lib/useTheme';

export function formatTime(t: Minutes, lang: 'en' | 'bn') {
  return toDate(t).toLocaleTimeString(lang === 'bn' ? 'bn-BD' : undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A time of day: the system's compact picker on iOS, the clock dialog on Android. */
export function TimeField({ value, onChange, label, disabled }: { value: Minutes; onChange: (t: Minutes) => void; label: string; disabled?: boolean }) {
  const { colors, spacing, radius } = useTheme();
  const lang = useLang();
  const handle = (e: DateTimePickerEvent, d?: Date) => {
    if (e.type === 'set' && d) {
      haptic('selection');
      onChange(fromDate(d));
    }
  };

  if (Platform.OS === 'ios') {
    return (
      <View style={{ opacity: disabled ? 0.4 : 1 }} pointerEvents={disabled ? 'none' : 'auto'} accessibilityLabel={label}>
        <DateTimePicker mode="time" display="compact" value={toDate(value)} onChange={handle} minuteInterval={5} />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatTime(value, lang)}`}
      disabled={disabled}
      onPress={() => DateTimePickerAndroid.open({ mode: 'time', value: toDate(value), onChange: handle })}
      style={({ pressed }) => ({
        opacity: disabled ? 0.4 : 1,
        paddingHorizontal: spacing.sm + 2,
        paddingVertical: 6,
        borderRadius: radius.sm,
        backgroundColor: pressed ? colors.primarySoft : colors.surfaceMuted,
      })}>
      <ThemedText variant="bodyStrong">{formatTime(value, lang)}</ThemedText>
    </Pressable>
  );
}
