/**
 * Reminder settings: kept on the phone (so scheduling works offline) and synced to Supabase
 * `reminder_settings` (so they survive a reinstall or a new phone). The newest copy wins.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/lib/auth';
import { defaultReminderSettings, normalizeSettings, type ReminderSettings } from '@/lib/reminderPlan';
import { requireSupabase } from '@/lib/supabase';

const KEY = 'nutrisnap.reminderSettings.v1';
const INTRO_KEY = 'nutrisnap.remindersIntroSeen.v1';

let current: ReminderSettings = defaultReminderSettings();
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function getReminderSettings(): ReminderSettings {
  return current;
}

async function loadFor(userId: string) {
  if (loadedFor === userId) return;
  loadedFor = userId;
  let local: ReminderSettings | null = null;
  try {
    const raw = await AsyncStorage.getItem(`${KEY}.${userId}`);
    if (raw) local = normalizeSettings(JSON.parse(raw));
  } catch {
    local = null;
  }
  if (local) {
    current = local;
    emit();
  }
  const { data, error } = await requireSupabase().from('reminder_settings').select('settings, updated_at').maybeSingle();
  if (error) {
    // Table not created yet, or offline: the phone's copy is used.
    console.warn('Loading reminder settings failed', error.message);
    return;
  }
  const remote = data ? normalizeSettings((data as { settings: unknown }).settings) : null;
  if (remote && (!local || Date.parse(remote.updatedAt) > Date.parse(local.updatedAt))) {
    current = remote;
    await AsyncStorage.setItem(`${KEY}.${userId}`, JSON.stringify(remote)).catch(() => undefined);
    emit();
  } else if (local && (!remote || Date.parse(local.updatedAt) > Date.parse(remote.updatedAt))) {
    pushRemote(local);
  }
}

function pushRemote(settings: ReminderSettings) {
  requireSupabase()
    .from('reminder_settings')
    .upsert({ settings, updated_at: settings.updatedAt }, { onConflict: 'user_id' })
    .then(({ error }) => error && console.warn('Saving reminder settings failed', error.message));
}

/** Save new settings (here and on the server). */
export function saveReminderSettings(next: ReminderSettings) {
  current = { ...next, updatedAt: new Date().toISOString() };
  emit();
  if (loadedFor) AsyncStorage.setItem(`${KEY}.${loadedFor}`, JSON.stringify(current)).catch(() => undefined);
  pushRemote(current);
}

/** Shared reminder settings for the signed-in user. */
export function useReminderSettings() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const settings = useSyncExternalStore(subscribe, getReminderSettings);
  useEffect(() => {
    if (userId) loadFor(userId).catch((e) => console.warn('Reminder settings', e));
  }, [userId]);
  return { settings, save: saveReminderSettings };
}

export async function introSeen(): Promise<boolean> {
  return (await AsyncStorage.getItem(INTRO_KEY).catch(() => null)) === '1';
}

export function markIntroSeen() {
  AsyncStorage.setItem(INTRO_KEY, '1').catch(() => undefined);
}

/** Fetch again from Supabase (e.g. after the coach changed a reminder). */
export async function reloadReminderSettings(userId: string) {
  loadedFor = null;
  await loadFor(userId);
}

/** Forget on sign-out. */
export function resetReminderSettings() {
  current = defaultReminderSettings();
  loadedFor = null;
  emit();
}
