import type { Profile } from '@/lib/profile';
import {
  decideSync,
  profileToRow,
  rowToProfile,
  type ProfileRow,
  type RemoteProfile,
  type StoredProfile,
} from '@/lib/profileSync';

jest.mock('@/lib/supabase', () => ({ requireSupabase: jest.fn() }));

const NOW = new Date('2026-12-16T12:00:00Z');

const base: Profile = {
  name: '  Rahim ',
  sex: 'male',
  age: 28,
  heightCm: 172,
  heightUnit: 'ftin',
  weightKg: 80,
  weightUnit: 'lb',
  activity: 'moderate',
  countryCode: 'bd',
  goal: 'lose',
  pace: 'moderate',
  diet: 'halal',
  avoidFoods: ' peanuts ',
  completedAt: '2026-12-01T09:00:00.000Z',
};

function asRow(input: ReturnType<typeof profileToRow>, updatedAt = '2026-12-10T00:00:00Z'): ProfileRow {
  return { ...input, updated_at: updatedAt };
}

describe('profileToRow', () => {
  const row = profileToRow(base, 'user-1', NOW);

  it('maps fields to database columns', () => {
    expect(row).toMatchObject({
      id: 'user-1',
      name: 'Rahim',
      sex: 'male',
      birth_year: 1998,
      height_cm: 172,
      height_unit: 'ftin',
      weight_kg: 80,
      weight_unit: 'lb',
      activity_level: 'moderate',
      country_code: 'BD',
      goal: 'lose',
      pace: 'moderate',
      diet: 'halal',
      allergies: 'peanuts',
      onboarded_at: base.completedAt,
      body_fat_pct: null,
      body_type: null,
    });
  });

  it('stores the calculated targets', () => {
    expect(row.targets?.calories).toBeGreaterThan(1500);
    expect(row.targets?.proteinG).toBeGreaterThan(0);
  });

  it('keeps optional fields when present', () => {
    const r = profileToRow({ ...base, bodyFatPct: 18, bodyType: 'muscular' }, 'u', NOW);
    expect(r.body_fat_pct).toBe(18);
    expect(r.body_type).toBe('muscular');
  });
});

describe('rowToProfile', () => {
  it('round-trips a profile (name and allergies trimmed, country upper-cased)', () => {
    const back = rowToProfile(asRow(profileToRow(base, 'user-1', NOW)), NOW);
    expect(back).toEqual({ ...base, name: 'Rahim', avoidFoods: 'peanuts', countryCode: 'BD' });
  });

  it('leaves out empty optional fields', () => {
    const back = rowToProfile(asRow(profileToRow({ ...base, goal: 'maintain', pace: undefined }, 'u', NOW)), NOW);
    expect('pace' in back).toBe(false);
    expect('bodyFatPct' in back).toBe(false);
    expect('bodyType' in back).toBe(false);
  });

  it('accepts numbers sent as strings', () => {
    const row = asRow(profileToRow(base, 'u', NOW));
    const back = rowToProfile(
      { ...row, height_cm: '172.5' as unknown as number, weight_kg: '80.2' as unknown as number, body_fat_pct: '15' as unknown as number },
      NOW,
    );
    expect(back.heightCm).toBe(172.5);
    expect(back.weightKg).toBe(80.2);
    expect(back.bodyFatPct).toBe(15);
  });

  it('ages the profile as the years pass', () => {
    const row = asRow(profileToRow(base, 'u', NOW));
    expect(rowToProfile(row, new Date('2028-06-01T00:00:00Z')).age).toBe(30);
  });
});

describe('decideSync', () => {
  const local = (patch: Partial<StoredProfile> = {}): StoredProfile => ({
    profile: base,
    ownerId: null,
    updatedAt: '2026-12-15T00:00:00Z',
    pending: true,
    ...patch,
  });
  const remote = (updatedAt = '2026-12-10T00:00:00Z'): RemoteProfile => ({ profile: base, updatedAt });

  it('uploads answers given before login when the user has no profile yet', () => {
    expect(decideSync(local(), null, 'u1')).toBe('upload');
  });

  it('uploads pre-login answers that are newer than the saved profile', () => {
    expect(decideSync(local(), remote('2026-12-10T00:00:00Z'), 'u1')).toBe('upload');
  });

  it('keeps the saved profile when it is newer than the pre-login answers', () => {
    expect(decideSync(local(), remote('2026-12-16T00:00:00Z'), 'u1')).toBe('adopt');
  });

  it('takes the server copy when the phone copy is already synced', () => {
    expect(decideSync(local({ ownerId: 'u1', pending: false }), remote(), 'u1')).toBe('adopt');
  });

  it('re-uploads a synced copy whose server row has gone', () => {
    expect(decideSync(local({ ownerId: 'u1', pending: false }), null, 'u1')).toBe('upload');
  });

  it("never uploads another user's profile", () => {
    expect(decideSync(local({ ownerId: 'u2', pending: false }), null, 'u1')).toBe('clear');
    expect(decideSync(local({ ownerId: 'u2', pending: true }), null, 'u1')).toBe('clear');
    expect(decideSync(local({ ownerId: 'u2', pending: false }), remote(), 'u1')).toBe('adopt');
  });

  it('adopts the server copy when there is nothing on the phone', () => {
    expect(decideSync(null, remote(), 'u1')).toBe('adopt');
    expect(decideSync(null, null, 'u1')).toBe('none');
  });
});
