import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import {
  decideSync,
  fetchRemoteProfile,
  upsertRemoteProfile,
  type StoredProfile,
} from '@/lib/profileSync';

export type Sex = 'male' | 'female';
export type HeightUnit = 'cm' | 'ftin';
export type WeightUnit = 'kg' | 'lb';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very' | 'extreme';
export type BodyType = 'slim' | 'average' | 'muscular' | 'higher';
export type Goal = 'lose' | 'maintain' | 'gain' | 'bulk';
export type Diet = 'nonveg' | 'vegetarian' | 'vegan' | 'halal';
export type Pace = 'slow' | 'moderate' | 'fast';

/** The user's profile. Body measurements are always stored in metric. */
export type Profile = {
  name: string;
  sex: Sex;
  age: number;
  heightCm: number;
  heightUnit: HeightUnit;
  weightKg: number;
  weightUnit: WeightUnit;
  activity: ActivityLevel;
  countryCode: string;
  bodyFatPct?: number;
  bodyType?: BodyType;
  goal: Goal;
  diet: Diet;
  avoidFoods: string;
  /** Only set for lose / gain / bulk goals. */
  pace?: Pace;
  /** Optional goal weight (kg) for the Progress chart. */
  goalWeightKg?: number;
  completedAt: string;
};

/** Goals that change weight and therefore need a target pace. */
export function goalNeedsPace(goal: Goal | undefined): boolean {
  return goal === 'lose' || goal === 'gain' || goal === 'bulk';
}


// ---------- On-phone copy ----------

const STORAGE_KEY = 'nutrisnap.profile.v2';
/** Before Supabase sync: the bare profile, made before login. */
const LEGACY_STORAGE_KEY = 'nutrisnap.profile.v1';

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<Profile>;
  return (
    typeof p.name === 'string' &&
    typeof p.age === 'number' &&
    typeof p.heightCm === 'number' &&
    typeof p.weightKg === 'number' &&
    typeof p.goal === 'string' &&
    typeof p.completedAt === 'string'
  );
}

function isStoredProfile(value: unknown): value is StoredProfile {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<StoredProfile>;
  return (
    isProfile(s.profile) &&
    (s.ownerId === null || typeof s.ownerId === 'string') &&
    typeof s.updatedAt === 'string' &&
    typeof s.pending === 'boolean'
  );
}

export async function loadStoredProfile(): Promise<StoredProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      return isStoredProfile(parsed) ? parsed : null;
    }
    // Upgrade the old format: answers given before login that Supabase hasn't seen.
    const legacyRaw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return null;
    const legacy: unknown = JSON.parse(legacyRaw);
    if (!isProfile(legacy)) return null;
    const upgraded: StoredProfile = { profile: legacy, ownerId: null, updatedAt: legacy.completedAt, pending: true };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(upgraded));
    await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
    return upgraded;
  } catch {
    // Missing or corrupt data: treat as a first run.
    return null;
  }
}

// ---------- Provider ----------

type ProfileContextValue = {
  profile: Profile | null;
  /** True until the phone's copy has been read. */
  loading: boolean;
  /**
   * True while a different user's copy is on the phone and we're fetching this user's
   * profile, so nobody sees someone else's data.
   */
  blocking: boolean;
  /** True while talking to Supabase. */
  syncing: boolean;
  /** Set when Supabase couldn't be reached; the phone's copy is shown meanwhile. */
  syncError: string | null;
  /** Logged in: saves to Supabase first (throws if that fails). Before login: phone only. */
  saveProfile: (profile: Profile) => Promise<void>;
  /** Fetch the latest copy from Supabase (e.g. when Settings opens). */
  refreshProfile: () => Promise<void>;
  /** Forget the profile on this phone (not in Supabase). */
  resetProfile: () => Promise<void>;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

const OFFLINE_MESSAGE = "Couldn't reach the server, so this is the copy saved on your phone.";

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  const [stored, setStored] = useState<StoredProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const storedRef = useRef<StoredProfile | null>(null);

  const write = useCallback(async (next: StoredProfile | null) => {
    if (next) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(STORAGE_KEY);
    storedRef.current = next;
    setStored(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadStoredProfile().then((s) => {
      if (cancelled) return;
      storedRef.current = s;
      setStored(s);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const sync = useCallback(
    async (uid: string) => {
      setSyncing(true);
      try {
        const remote = await fetchRemoteProfile(uid);
        const local = storedRef.current;
        switch (decideSync(local, remote, uid)) {
          case 'upload': {
            const updatedAt = await upsertRemoteProfile(local!.profile, uid);
            await write({ profile: local!.profile, ownerId: uid, updatedAt, pending: false });
            break;
          }
          case 'adopt':
            await write({ profile: remote!.profile, ownerId: uid, updatedAt: remote!.updatedAt, pending: false });
            break;
          case 'clear':
            await write(null);
            break;
          case 'none':
            break;
        }
        setSyncError(null);
      } catch (e) {
        console.warn('Profile sync failed', e);
        // Never keep showing another user's profile if we can't check this one's.
        const local = storedRef.current;
        if (local && local.ownerId !== null && local.ownerId !== uid) await write(null);
        setSyncError(OFFLINE_MESSAGE);
      } finally {
        setSyncing(false);
      }
    },
    [write],
  );

  // After login (or app start while logged in), bring the phone and Supabase in line.
  useEffect(() => {
    if (loading || !userId) return;
    sync(userId);
  }, [loading, userId, sync]);

  const saveProfile = useCallback(
    async (p: Profile) => {
      if (userId) {
        const updatedAt = await upsertRemoteProfile(p, userId);
        await write({ profile: p, ownerId: userId, updatedAt, pending: false });
        setSyncError(null);
      } else {
        await write({ profile: p, ownerId: null, updatedAt: new Date().toISOString(), pending: true });
      }
    },
    [userId, write],
  );

  const refreshProfile = useCallback(async () => {
    if (userId) await sync(userId);
  }, [userId, sync]);

  const resetProfile = useCallback(async () => {
    await write(null);
  }, [write]);

  const belongsToSomeoneElse = !!stored && !!userId && stored.ownerId !== null && stored.ownerId !== userId;
  const blocking = belongsToSomeoneElse;
  const profile = belongsToSomeoneElse ? null : (stored?.profile ?? null);

  const value = useMemo(
    () => ({ profile, loading, blocking, syncing, syncError, saveProfile, refreshProfile, resetProfile }),
    [profile, loading, blocking, syncing, syncError, saveProfile, refreshProfile, resetProfile],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used inside <ProfileProvider>');
  return ctx;
}
