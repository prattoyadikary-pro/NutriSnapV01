/**
 * Local reminders with expo-notifications: channels, action buttons, scheduling and taps.
 * The planning rules (what to schedule when) are pure and live in lib/reminderPlan.ts.
 *
 * Imported from index.ts before the router, so the notification handler, the response listener and
 * the Android background task exist even when a button is tapped while the app is closed.
 * See docs/reminders.md for how to test on real phones.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { translate, type Lang, type StringKey } from '@/lib/i18n';
import { localDayKey } from '@/lib/meals';
import {
  planReminders,
  type PlannedReminder,
  type ReminderChannel,
  type ReminderKind,
  type ReminderSettings,
  type TodayState,
} from '@/lib/reminderPlan';
import { addWater } from '@/lib/water';

export const CATEGORY_WATER = 'water_reminder';
export const CATEGORY_MEAL = 'meal_reminder';
export const ACTION_LOG_WATER = 'log_water';
export const ACTION_SCAN_MEAL = 'scan_meal';
const TASK = 'nutrisnap-notification-task';
const ID_PREFIX = 'nr_';
const LANG_KEY = 'nutrisnap.language.v1';
const HANDLED_KEY = 'nutrisnap.handledResponses.v1';

export type ReminderData = { url: string; kind: ReminderKind | 'test'; day: string; sig: string };

// ---------------------------------------------------------------------------
// What's happened today, for smart suppression while the app is open
// ---------------------------------------------------------------------------

let today: (TodayState & { day: string }) | null = null;
/** Called by ReminderSync whenever today's meals or water change. */
export function setTodayState(state: TodayState) {
  today = { ...state, day: localDayKey(new Date()) };
}

function shouldSuppress(data: Partial<ReminderData>): boolean {
  if (!today || today.day !== localDayKey(new Date()) || data.day !== today.day) return false;
  if (data.kind === 'water') return today.waterGoalReached;
  if (data.kind === 'breakfast' || data.kind === 'lunch' || data.kind === 'dinner') return today.loggedMealTypes.has(data.kind);
  return false;
}

// Show reminders as banners while the app is open (but skip ones that no longer apply).
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const show = !shouldSuppress((n.request.content.data ?? {}) as Partial<ReminderData>);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
  },
});

// ---------------------------------------------------------------------------
// Channels (Android) and action buttons
// ---------------------------------------------------------------------------

async function currentLang(): Promise<Lang> {
  try {
    return (await AsyncStorage.getItem(LANG_KEY)) === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

let setupFor: Lang | null = null;
/** Create the Android channels and the action-button categories (again when the language changes). */
export async function ensureSetup(lang: Lang): Promise<void> {
  if (setupFor === lang) return;
  const t = (k: StringKey) => translate(lang, k);
  if (Platform.OS === 'android') {
    // A channel's sound and importance can't change after it's created (only its name), so these stay fixed.
    const channels: [ReminderChannel, StringKey][] = [
      ['meals', 'notif.channel.meals'],
      ['water', 'notif.channel.water'],
      ['sleep', 'notif.channel.sleep'],
    ];
    for (const [id, name] of channels) {
      await Notifications.setNotificationChannelAsync(id, {
        name: t(name),
        importance: id === 'sleep' ? Notifications.AndroidImportance.DEFAULT : Notifications.AndroidImportance.HIGH,
        lightColor: '#15803D',
      });
    }
  }
  try {
    await Notifications.setNotificationCategoryAsync(CATEGORY_WATER, [
      // Adds a glass without opening the app.
      { identifier: ACTION_LOG_WATER, buttonTitle: t('notif.action.logWater'), options: { opensAppToForeground: false } },
    ]);
    await Notifications.setNotificationCategoryAsync(CATEGORY_MEAL, [
      { identifier: ACTION_SCAN_MEAL, buttonTitle: t('notif.action.scanMeal'), options: { opensAppToForeground: true } },
    ]);
  } catch (e) {
    // Categories need a development build; Expo Go shows reminders without buttons.
    console.warn('Notification buttons unavailable', e);
  }
  setupFor = lang;
}

// ---------------------------------------------------------------------------
// Permission
// ---------------------------------------------------------------------------

export type PermissionState = 'granted' | 'denied' | 'undetermined';

export async function permissionState(): Promise<PermissionState> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

/** Ask for permission (Android 13+ only shows the prompt once a channel exists, so set up first). */
export async function requestPermission(lang: Lang): Promise<PermissionState> {
  await ensureSetup(lang);
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

// ---------------------------------------------------------------------------
// Scheduling (a rolling window; see reminderPlan.ts for why)
// ---------------------------------------------------------------------------

const URL_FOR: Record<ReminderKind, string> = {
  breakfast: '/scan',
  lunch: '/scan',
  dinner: '/scan',
  snack: '/scan',
  water: '/',
  winddown: '/',
  wake: '/',
};

function contentFor(r: PlannedReminder, lang: Lang): Notifications.NotificationContentInput {
  const t = (k: string) => translate(lang, k as StringKey);
  const meal = r.channel === 'meals';
  const data: ReminderData = { url: URL_FOR[r.kind], kind: r.kind, day: r.day, sig: `${lang}${r.variant}` };
  return {
    title: t(`notif.${r.kind}.title`),
    body: t(`notif.${r.kind}.${r.variant}`),
    data,
    sound: r.channel === 'sleep' ? undefined : 'default',
    ...(r.kind === 'water' ? { categoryIdentifier: CATEGORY_WATER } : meal ? { categoryIdentifier: CATEGORY_MEAL } : {}),
  };
}

let syncing: Promise<number> = Promise.resolve(0);

/**
 * Bring the phone's scheduled reminders in line with the settings: cancel what's no longer wanted,
 * add what's missing, keep the rest (so nothing is rescheduled needlessly). Returns how many are scheduled.
 * Calls run one after another.
 */
export function syncReminders(settings: ReminderSettings, state: TodayState, lang: Lang): Promise<number> {
  syncing = syncing.catch(() => 0).then(() => doSync(settings, state, lang));
  return syncing;
}

async function doSync(settings: ReminderSettings, state: TodayState, lang: Lang): Promise<number> {
  if ((await permissionState()) !== 'granted') return 0;
  await ensureSetup(lang);
  const plan = planReminders(settings, new Date(), state);
  const wanted = new Map(plan.map((r) => [r.id, r]));
  const existing = (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n.identifier.startsWith(ID_PREFIX));
  const have = new Set<string>();

  for (const n of existing) {
    const r = wanted.get(n.identifier);
    const sig = (n.content.data as Partial<ReminderData> | undefined)?.sig;
    if (r && sig === `${lang}${r.variant}`) have.add(n.identifier);
    else await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
  }
  for (const r of plan) {
    if (have.has(r.id)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: contentFor(r, lang),
      // Delivery may be a few minutes late on Android (we don't ask for exact alarms; see docs/reminders.md).
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: r.channel },
    });
  }
  return plan.length;
}

/** Remove every reminder this module scheduled (e.g. on sign-out). The weigh-in reminder is kept. */
export async function cancelAllReminders(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith(ID_PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

/** A water reminder (with its button) in 5 seconds, to check everything works. */
export async function sendTestReminder(lang: Lang): Promise<void> {
  await ensureSetup(lang);
  const data: ReminderData = { url: '/reminders', kind: 'test', day: localDayKey(new Date()), sig: lang };
  await Notifications.scheduleNotificationAsync({
    identifier: `test_${Date.now()}`,
    content: {
      title: translate(lang, 'notif.test.title'),
      body: translate(lang, 'notif.test.body'),
      data,
      sound: 'default',
      categoryIdentifier: CATEGORY_WATER,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: 'water' },
  });
}

// ---------------------------------------------------------------------------
// Taps and buttons
// ---------------------------------------------------------------------------

/** The same tap can arrive through the listener, the background task and the launch response. */
async function firstTime(key: string): Promise<boolean> {
  try {
    const list: string[] = JSON.parse((await AsyncStorage.getItem(HANDLED_KEY)) ?? '[]');
    if (list.includes(key)) return false;
    await AsyncStorage.setItem(HANDLED_KEY, JSON.stringify([...list, key].slice(-40)));
  } catch {
    // Storage trouble: handle it anyway.
  }
  return true;
}

/** Handle the "Log a glass" button. Works without the app on screen. */
async function handleAction(identifier: string, action: string): Promise<boolean> {
  if (action !== ACTION_LOG_WATER) return false;
  if (!(await firstTime(`${identifier}:${action}`))) return true;
  try {
    await addWater(localDayKey(new Date()), 1);
    await Notifications.dismissNotificationAsync(identifier).catch(() => undefined);
  } catch (e) {
    console.warn('Logging water from a reminder failed', e);
  }
  return true;
}

/** Where a tap should take the user. */
function urlFor(response: Notifications.NotificationResponse): string | null {
  if (response.actionIdentifier === ACTION_SCAN_MEAL) return '/scan';
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const url = (response.notification.request.content.data as Partial<ReminderData> | undefined)?.url;
  return typeof url === 'string' && url.startsWith('/') ? url : null;
}

let navigationReady = false;
let pendingUrl: string | null = null;

function go(url: string) {
  if (!navigationReady) {
    pendingUrl = url;
    return;
  }
  router.navigate(url as Href);
}

async function handleResponse(response: Notifications.NotificationResponse) {
  const id = response.notification.request.identifier;
  if (await handleAction(id, response.actionIdentifier)) return;
  const url = urlFor(response);
  if (url && (await firstTime(`${id}:${response.actionIdentifier}`))) go(url);
}

// Registered at load so taps that launch the app (iOS) aren't missed.
Notifications.addNotificationResponseReceivedListener((r) => {
  handleResponse(r).catch((e) => console.warn('Handling a notification tap failed', e));
});

/** Call once the signed-in screens are mounted: opens the screen for a tap that launched the app. */
export function markNavigationReady() {
  navigationReady = true;
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    Notifications.clearLastNotificationResponse();
    handleResponse(last).catch(() => undefined);
  }
  if (pendingUrl) {
    const url = pendingUrl;
    pendingUrl = null;
    setTimeout(() => router.navigate(url as Href), 0);
  }
}

export function markNavigationGone() {
  navigationReady = false;
}

// Android runs this (and not the listener) when a button is tapped while the app is closed.
TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  if (data && typeof data === 'object' && 'actionIdentifier' in data) {
    await handleAction(data.notification.request.identifier, data.actionIdentifier);
  }
  return Notifications.BackgroundNotificationTaskResult.NoData;
});
Notifications.registerTaskAsync(TASK).catch(() => undefined);

export { currentLang };
