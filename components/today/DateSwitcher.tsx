import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

type Props = {
  date: Date;
  onChange: (date: Date) => void;
  /** How many days back the user can go. */
  maxDaysBack: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Whole days from `date` back to today (0 = today). */
export function daysAgo(date: Date, now = new Date()): number {
  return Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / DAY_MS);
}

export function dayLabel(date: Date, now = new Date(), t?: (k: 'today.today' | 'today.yesterday') => string, locale?: string): string {
  const ago = daysAgo(date, now);
  if (ago === 0) return t ? t('today.today') : 'Today';
  if (ago === 1) return t ? t('today.yesterday') : 'Yesterday';
  return date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** ‹ Today › : step through past days. */
export function DateSwitcher({ date, onChange, maxDaysBack }: Props) {
  const { colors, spacing, radius } = useTheme();
  const { t, lang } = useI18n();
  const label = dayLabel(date, new Date(), t, lang === 'bn' ? 'bn-BD' : undefined);
  const ago = daysAgo(date);
  const shift = (days: number) => onChange(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12));

  const arrow = (dir: 'back' | 'forward', disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir === 'back' ? t('today.previousDay') : t('today.nextDay')}
      disabled={disabled}
      hitSlop={8}
      onPress={() => shift(dir === 'back' ? -1 : 1)}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.3 : pressed ? 0.6 : 1,
      })}>
      <Ionicons name={dir === 'back' ? 'chevron-back' : 'chevron-forward'} size={22} color={colors.text} />
    </Pressable>
  );

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.surface,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: spacing.xxs,
      }}>
      {arrow('back', ago >= maxDaysBack)}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ago === 0 ? label : t('today.backToToday', { day: label })}
        disabled={ago === 0}
        onPress={() => onChange(new Date())}>
        <ThemedText variant="bodyStrong">{label}</ThemedText>
      </Pressable>
      {arrow('forward', ago <= 0)}
    </View>
  );
}
