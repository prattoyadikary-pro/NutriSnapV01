import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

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
  completedAt: string;
};

/** Goals that change weight and therefore need a target pace. */
export function goalNeedsPace(goal: Goal | undefined): boolean {
  return goal === 'lose' || goal === 'gain' || goal === 'bulk';
}

const STORAGE_KEY = 'nutrisnap.profile.v1';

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

export async function loadProfile(): Promise<Profile | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isProfile(parsed) ? parsed : null;
  } catch {
    // Missing or corrupt data: treat as a first run.
    return null;
  }
}

type ProfileContextValue = {
  profile: Profile | null;
  loading: boolean;
  saveProfile: (profile: Profile) => Promise<void>;
  resetProfile: () => Promise<void>;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadProfile().then((p) => {
      if (cancelled) return;
      setProfile(p);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveProfile = useCallback(async (p: Profile) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    setProfile(p);
  }, []);

  const resetProfile = useCallback(async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    setProfile(null);
  }, []);

  const value = useMemo(
    () => ({ profile, loading, saveProfile, resetProfile }),
    [profile, loading, saveProfile, resetProfile],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used inside <ProfileProvider>');
  return ctx;
}
