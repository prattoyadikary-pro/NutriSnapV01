/**
 * Moving the profile between the phone (AsyncStorage) and Supabase (public.profiles).
 *
 * Onboarding happens before login, so the first copy of a profile is always on the phone.
 * After login it is uploaded, and from then on Supabase is the source of truth: Settings
 * saves go to Supabase first, and the phone keeps a cached copy so the app opens offline.
 *
 * The mapping and the "which copy wins" rule are pure functions, tested in
 * lib/__tests__/profileSync.test.ts.
 */
import { calculateTargets, type NutritionTargets } from '@/lib/nutrition';
import type { ActivityLevel, BodyType, Diet, Goal, HeightUnit, Pace, Profile, Sex, WeightUnit } from '@/lib/profile';
import { requireSupabase } from '@/lib/supabase';

/** A row of public.profiles (see supabase/migrations). */
export type ProfileRow = {
  id: string;
  name: string;
  sex: Sex;
  birth_year: number;
  height_cm: number;
  height_unit: HeightUnit;
  weight_kg: number;
  weight_unit: WeightUnit;
  activity_level: ActivityLevel;
  country_code: string;
  body_fat_pct: number | null;
  body_type: BodyType | null;
  goal: Goal;
  pace: Pace | null;
  diet: Diet;
  allergies: string;
  goal_weight_kg?: number | null;
  targets: NutritionTargets | null;
  onboarded_at: string;
  created_at?: string;
  updated_at: string;
};

/** What the app writes; the database fills in created_at / updated_at. */
export type ProfileRowInput = Omit<ProfileRow, 'created_at' | 'updated_at'>;

/** The phone's cached copy of the profile and who it belongs to. */
export type StoredProfile = {
  profile: Profile;
  /** Supabase user id this copy belongs to; null if made before logging in. */
  ownerId: string | null;
  /** When this copy last changed (ISO). */
  updatedAt: string;
  /** True if this copy has changes Supabase doesn't have yet. */
  pending: boolean;
};

export type RemoteProfile = { profile: Profile; updatedAt: string };

export function profileToRow(profile: Profile, userId: string, now: Date = new Date()): ProfileRowInput {
  return {
    id: userId,
    name: profile.name.trim(),
    sex: profile.sex,
    birth_year: now.getFullYear() - profile.age,
    height_cm: profile.heightCm,
    height_unit: profile.heightUnit,
    weight_kg: profile.weightKg,
    weight_unit: profile.weightUnit,
    activity_level: profile.activity,
    country_code: profile.countryCode.toUpperCase(),
    body_fat_pct: profile.bodyFatPct ?? null,
    body_type: profile.bodyType ?? null,
    goal: profile.goal,
    pace: profile.pace ?? null,
    diet: profile.diet,
    allergies: profile.avoidFoods.trim(),
    // Only sent once set, so saving still works on databases without the column yet.
    ...(profile.goalWeightKg !== undefined ? { goal_weight_kg: profile.goalWeightKg } : {}),
    targets: calculateTargets(profile),
    onboarded_at: profile.completedAt,
  };
}

function toNumber(value: unknown): number {
  return typeof value === 'number' ? value : Number(value);
}

export function rowToProfile(row: ProfileRow, now: Date = new Date()): Profile {
  const profile: Profile = {
    name: row.name,
    sex: row.sex,
    age: now.getFullYear() - toNumber(row.birth_year),
    heightCm: toNumber(row.height_cm),
    heightUnit: row.height_unit,
    weightKg: toNumber(row.weight_kg),
    weightUnit: row.weight_unit,
    activity: row.activity_level,
    countryCode: row.country_code,
    goal: row.goal,
    diet: row.diet,
    avoidFoods: row.allergies ?? '',
    completedAt: row.onboarded_at,
  };
  // Leave optional fields out entirely (not undefined) so comparisons stay simple.
  if (row.body_fat_pct !== null && row.body_fat_pct !== undefined) profile.bodyFatPct = toNumber(row.body_fat_pct);
  if (row.body_type) profile.bodyType = row.body_type;
  if (row.pace) profile.pace = row.pace;
  if (row.goal_weight_kg !== null && row.goal_weight_kg !== undefined) profile.goalWeightKg = toNumber(row.goal_weight_kg);
  return profile;
}

export type SyncDecision =
  /** Send the phone's copy to Supabase. */
  | 'upload'
  /** Replace the phone's copy with the one from Supabase. */
  | 'adopt'
  /** Nothing to do. */
  | 'none'
  /** The phone's copy belongs to someone else and this user has no profile: forget it. */
  | 'clear';

/** Which copy should win after `userId` logs in or the profile is refreshed. */
export function decideSync(local: StoredProfile | null, remote: RemoteProfile | null, userId: string): SyncDecision {
  if (!local) return remote ? 'adopt' : 'none';

  const mine = local.ownerId === null || local.ownerId === userId;
  if (!mine) return remote ? 'adopt' : 'clear';

  if (!remote) return 'upload';
  if (local.pending) {
    // Answers given on this phone that Supabase hasn't seen: the newer copy wins.
    return Date.parse(local.updatedAt) > Date.parse(remote.updatedAt) ? 'upload' : 'adopt';
  }
  return 'adopt';
}

/** The signed-in user's profile from Supabase, or null if they don't have one yet. */
export async function fetchRemoteProfile(userId: string): Promise<RemoteProfile | null> {
  const { data, error } = await requireSupabase().from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as ProfileRow;
  return { profile: rowToProfile(row), updatedAt: row.updated_at };
}

/** Create or update the user's profile row. Returns the server's updated_at. */
export async function upsertRemoteProfile(profile: Profile, userId: string): Promise<string> {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .upsert(profileToRow(profile, userId), { onConflict: 'id' })
    .select('updated_at')
    .single();
  if (error) throw error;
  return (data as { updated_at: string }).updated_at;
}
