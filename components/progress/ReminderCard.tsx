import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { DEFAULT_REMINDER, loadReminder, saveReminder, WEEKDAYS, type ReminderFrequency, type ReminderSettings } from '@/lib/reminders';
import { useTheme } from '@/lib/useTheme';

const FREQUENCIES: { value: ReminderFrequency; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'daily', label: 'Daily' },
];
const HOURS = [7, 8, 9, 20];

const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Weigh-in reminder setting: off, weekly on a chosen day, or daily, at a chosen time. */
export function ReminderCard() {
  const { spacing } = useTheme();
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER);

  useEffect(() => {
    loadReminder().then(setSettings);
  }, []);

  async function update(next: ReminderSettings) {
    setSettings(next);
    try {
      const ok = await saveReminder(next);
      if (!ok) {
        setSettings({ ...next, frequency: 'off' });
        Alert.alert('Notifications are off', 'To get weigh-in reminders, allow notifications for NutriSnap in your phone settings.');
      }
    } catch (e) {
      console.warn('Saving reminder failed', e);
      Alert.alert('Reminder not saved', 'Please try again.');
    }
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <ThemedText variant="subheading">Weigh-in reminder</ThemedText>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
        {FREQUENCIES.map((f) => (
          <Chip
            key={f.value}
            role="radio"
            label={f.label}
            selected={settings.frequency === f.value}
            onPress={() => update({ ...settings, frequency: f.value })}
            style={{ flex: 1, alignItems: 'center' }}
          />
        ))}
      </View>
      {settings.frequency === 'weekly' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Day" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {WEEKDAYS.map((d, i) => (
            <Chip key={d} role="radio" label={d} selected={settings.weekday === i + 1} onPress={() => update({ ...settings, weekday: i + 1 })} />
          ))}
        </View>
      ) : null}
      {settings.frequency !== 'off' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Time" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {HOURS.map((h) => (
            <Chip key={h} role="radio" label={hourLabel(h)} selected={settings.hour === h} onPress={() => update({ ...settings, hour: h })} />
          ))}
        </View>
      ) : null}
      <ThemedText variant="caption" color="textMuted">
        {settings.frequency === 'off'
          ? 'Weighing in once a week, at the same time of day, gives the clearest trend.'
          : settings.frequency === 'weekly'
            ? `We'll remind you every ${WEEKDAYS[settings.weekday - 1]} at ${hourLabel(settings.hour)}.`
            : `We'll remind you every day at ${hourLabel(settings.hour)}.`}
      </ThemedText>
    </Card>
  );
}
