// Chat cards: what the coach shows for tool results and proposed actions.
// Shared by the Edge Function and the app (pure TypeScript, no imports), tested from jest.
//
// Rule: anything that saves, changes or deletes data is only ever a *proposal* card here. The app
// shows Confirm / Cancel (or "Log it") and carries the action out itself after the user taps.

export type CardStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed' | 'done';

export type CardItem = {
  name: string;
  local_name: string | null;
  grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  source: 'ai' | 'database';
  food_id: string | null;
  per100: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number } | null;
  serving: { size: number; unit: string } | null;
};

export type Totals = { calories: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number };
export type MealTypeName = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type ReminderTarget = 'breakfast' | 'lunch' | 'dinner' | 'snack1' | 'snack2' | 'water' | 'sleep' | 'wake';
export type ReminderChange = { target: ReminderTarget; enabled: boolean; time?: number; every_minutes?: number; start?: number; end?: number };
export type ScreenName = 'scan' | 'today' | 'plan' | 'progress' | 'reminders';
export type Place = {
  id: string;
  name: string;
  address: string | null;
  rating: number | null;
  ratings: number | null;
  open_now: boolean | null;
  distance_m: number | null;
  maps_url: string | null;
};

type Base = { id: string; status: CardStatus; result?: string };

export type Card =
  | (Base & { kind: 'confirm'; action: 'log_water'; payload: { glasses: number } })
  | (Base & { kind: 'confirm'; action: 'log_weight'; payload: { weight_kg: number } })
  | (Base & { kind: 'confirm'; action: 'log_meal'; payload: { meal_type: MealTypeName; description: string; items: CardItem[]; totals: Totals } })
  | (Base & { kind: 'confirm'; action: 'set_reminder'; payload: ReminderChange })
  | (Base & { kind: 'confirm'; action: 'create_meal_plan'; payload: { days: 1 | 7; budget: 'low' | 'medium' | 'high' } })
  | (Base & {
      kind: 'meal';
      payload: {
        meal_type: MealTypeName;
        name: string;
        craving: string | null;
        items: CardItem[];
        totals: Totals;
        /** Calories left today before and after this meal (negative = above target). */
        remaining_before: number | null;
        remaining_after: number | null;
      };
    })
  /** places: whether the server can list places (GOOGLE_PLACES_API_KEY set). If not, the app skips asking for location. */
  | (Base & { kind: 'nearby'; payload: { query: string; places: boolean } })
  | (Base & { kind: 'directions'; payload: { name: string; place_id: string | null; address: string | null } })
  | (Base & { kind: 'nav'; payload: { screen: ScreenName } })
  | (Base & { kind: 'memory'; payload: { fact: string } })
  | (Base & {
      kind: 'today';
      payload: { totals: Totals; targets: Totals | null; glasses: number; water_goal: number | null; meals: number };
    })
  | (Base & {
      kind: 'week';
      payload: {
        days: { day: string; calories: number; protein_g: number; glasses: number; meals: number }[];
        averages: { calories: number; protein_g: number; glasses: number };
        targets: { calories: number; protein_g: number; glasses: number } | null;
        days_logged: number;
      };
    })
  | (Base & { kind: 'scan'; payload: { photo_path: string; items: CardItem[]; totals: Totals } });

export type ConfirmAction = Extract<Card, { kind: 'confirm' }>['action'];

/** Cards that need a tap before anything is saved. */
export const needsConfirmation = (c: Card) => c.kind === 'confirm' || c.kind === 'meal' || c.kind === 'scan' || c.kind === 'memory';

const r1 = (n: number) => Math.round(n * 10) / 10;

export function sumItems(items: Pick<CardItem, 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g'>[]): Totals {
  const t = items.reduce(
    (s, i) => ({ calories: s.calories + i.calories, protein_g: s.protein_g + i.protein_g, carbs_g: s.carbs_g + i.carbs_g, fat_g: s.fat_g + i.fat_g, fibre_g: s.fibre_g + i.fibre_g }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0 },
  );
  return { calories: Math.round(t.calories), protein_g: r1(t.protein_g), carbs_g: r1(t.carbs_g), fat_g: r1(t.fat_g), fibre_g: r1(t.fibre_g) };
}

/** Straight-line distance in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.asin(Math.sqrt(h)));
}

/** Google Maps URLs (no API key): open the app if installed, else the website. */
export const mapsSearchUrl = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${query} near me`)}`;

export function mapsDirectionsUrl(place: { name: string; place_id?: string | null; address?: string | null }): string {
  const destination = place.address ? `${place.name}, ${place.address}` : place.name;
  const id = place.place_id ? `&destination_place_id=${encodeURIComponent(place.place_id)}` : '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}${id}`;
}

// ---------------------------------------------------------------------------
// Reminders: apply a change to the app's reminder settings (see lib/reminderPlan.ts)
// ---------------------------------------------------------------------------

const DAYS_ALL = [0, 1, 2, 3, 4, 5, 6];
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function applyReminderChange(settings: unknown, change: ReminderChange, nowIso: string): Record<string, unknown> {
  const s: Record<string, unknown> = isObj(settings) ? JSON.parse(JSON.stringify(settings)) : { version: 1 };
  const obj = (k: string, d: Record<string, unknown>) => (isObj(s[k]) ? (s[k] as Record<string, unknown>) : (s[k] = d));
  switch (change.target) {
    case 'breakfast':
    case 'lunch':
    case 'dinner': {
      const meals = obj('meals', {});
      const defaults = { breakfast: 510, lunch: 810, dinner: 1230 };
      const cur = isObj(meals[change.target]) ? (meals[change.target] as Record<string, unknown>) : { time: defaults[change.target], days: DAYS_ALL };
      meals[change.target] = { ...cur, enabled: change.enabled, ...(change.time !== undefined ? { time: change.time } : {}) };
      break;
    }
    case 'snack1':
    case 'snack2': {
      const i = change.target === 'snack1' ? 0 : 1;
      const snacks = Array.isArray(s.snacks) ? [...(s.snacks as unknown[])] : [];
      while (snacks.length < 2) snacks.push({ enabled: false, time: snacks.length === 0 ? 660 : 990, days: DAYS_ALL });
      const cur = isObj(snacks[i]) ? (snacks[i] as Record<string, unknown>) : {};
      snacks[i] = { ...cur, enabled: change.enabled, ...(change.time !== undefined ? { time: change.time } : {}) };
      s.snacks = snacks;
      break;
    }
    case 'water': {
      const w = obj('water', { everyMinutes: 90, start: 540, end: 1260, days: DAYS_ALL });
      Object.assign(w, {
        enabled: change.enabled,
        ...(change.every_minutes !== undefined ? { everyMinutes: change.every_minutes } : {}),
        ...(change.start !== undefined ? { start: change.start } : {}),
        ...(change.end !== undefined ? { end: change.end } : {}),
      });
      break;
    }
    case 'sleep': {
      const sl = obj('sleep', { bedtime: 1350, windDownMinutes: 30, wakeEnabled: false, wake: 420, days: DAYS_ALL });
      Object.assign(sl, { enabled: change.enabled, ...(change.time !== undefined ? { bedtime: change.time } : {}) });
      break;
    }
    case 'wake': {
      const sl = obj('sleep', { enabled: true, bedtime: 1350, windDownMinutes: 30, wake: 420, days: DAYS_ALL });
      Object.assign(sl, { wakeEnabled: change.enabled, ...(change.enabled ? { enabled: true } : {}), ...(change.time !== undefined ? { wake: change.time } : {}) });
      break;
    }
  }
  s.updatedAt = nowIso;
  return s;
}
