/**
 * Weigh-in reminder: a repeating local notification (no server, works in Expo Go).
 * The setting is kept on the phone, since notifications are scheduled per device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export type ReminderFrequency = 'off' | 'daily' | 'weekly';
export type ReminderSettings = {
  frequency: ReminderFrequency;
  /** 1 = Sunday … 7 = Saturday (expo-notifications weekday numbers). */
  weekday: number;
  hour: number;
};

const KEY = 'nutrisnap.weighReminder.v1';
const CHANNEL = 'weigh-in';
export const DEFAULT_REMINDER: ReminderSettings = { frequency: 'off', weekday: 2, hour: 8 };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

type Stored = ReminderSettings & { notificationId?: string };

export async function loadReminder(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_REMINDER;
    const s = JSON.parse(raw) as Stored;
    return { frequency: s.frequency ?? 'off', weekday: s.weekday ?? 2, hour: s.hour ?? 8 };
  } catch {
    return DEFAULT_REMINDER;
  }
}

/**
 * Save the setting and (re)schedule the notification. Returns false if the user didn't allow
 * notifications (the setting is then saved as off).
 */
export async function saveReminder(settings: ReminderSettings): Promise<boolean> {
  const raw = await AsyncStorage.getItem(KEY);
  const previous = raw ? (JSON.parse(raw) as Stored) : null;
  if (previous?.notificationId) {
    await Notifications.cancelScheduledNotificationAsync(previous.notificationId).catch(() => undefined);
  }

  if (settings.frequency === 'off') {
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...settings }));
    return true;
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') {
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...settings, frequency: 'off' }));
    return false;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Weigh-in reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const trigger: Notifications.NotificationTriggerInput =
    settings.frequency === 'daily'
      ? { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: settings.hour, minute: 0, channelId: CHANNEL }
      : {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: settings.weekday,
          hour: settings.hour,
          minute: 0,
          channelId: CHANNEL,
        };
  const notificationId = await Notifications.scheduleNotificationAsync({
    content: { title: 'Time to weigh in', body: 'Log your weight in NutriSnap to keep your progress chart up to date.' },
    trigger,
  });
  await AsyncStorage.setItem(KEY, JSON.stringify({ ...settings, notificationId }));
  return true;
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
