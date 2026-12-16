/**
 * Input validation for onboarding. Every validator returns a friendly error
 * message, or null when the value is fine. Text inputs arrive as raw strings.
 */
export const MIN_AGE = 13;
export const ADULT_AGE = 18;
export const MAX_AGE = 100;

// Accept letters from any script (e.g. Bangla) by rejecting digits and symbols
// rather than whitelisting A–Z. Must not start with punctuation.
const NAME_FORBIDDEN = /[0-9!@#$%^&*()_+=[\]{};:"\\|,<>/?~`]/;
const NAME_BAD_START = /^['. -]/;
const WHOLE_NUMBER = /^\d+$/;
const ONE_DECIMAL = /^\d+([.,]\d)?$/;

/** Parse a number typed by the user, accepting "," as decimal separator. */
export function parseDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

export function validateName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Please enter your name.';
  if (name.length > 40) return 'That name is a bit long. Please keep it under 40 characters.';
  if (NAME_FORBIDDEN.test(name) || NAME_BAD_START.test(name)) return 'Names can only contain letters, spaces, apostrophes and hyphens.';
  return null;
}

export function validateAge(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Please enter your age.';
  if (!WHOLE_NUMBER.test(value)) return 'Please enter your age as a whole number, like 25.';
  const age = Number(value);
  if (age < MIN_AGE) return `Sorry, NutriSnap is for ages ${MIN_AGE} and up.`;
  if (age > MAX_AGE) return 'Please check your age. That looks a little high.';
  return null;
}

export function isTeen(raw: string): boolean {
  const age = Number(raw.trim());
  return WHOLE_NUMBER.test(raw.trim()) && age >= MIN_AGE && age < ADULT_AGE;
}

const HEIGHT_RANGE_CM = { min: 100, max: 250 };

export function validateHeightCm(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Please enter your height.';
  if (!ONE_DECIMAL.test(value)) return 'Please enter your height as a number, like 165.';
  const cm = parseDecimal(value);
  if (cm < HEIGHT_RANGE_CM.min || cm > HEIGHT_RANGE_CM.max)
    return `Please enter a height between ${HEIGHT_RANGE_CM.min} and ${HEIGHT_RANGE_CM.max} cm.`;
  return null;
}

export function validateHeightFtIn(ftRaw: string, inRaw: string): string | null {
  const ftStr = ftRaw.trim();
  const inStr = inRaw.trim() || '0';
  if (!ftStr) return 'Please enter your height in feet.';
  if (!WHOLE_NUMBER.test(ftStr) || !WHOLE_NUMBER.test(inStr))
    return 'Please use whole numbers for feet and inches.';
  const inch = Number(inStr);
  if (inch > 11) return 'Inches should be between 0 and 11.';
  // 3 ft 3 in (39 in) to 8 ft 2 in (98 in), roughly the same as 100–250 cm.
  const totalInches = Number(ftStr) * 12 + inch;
  if (totalInches < 39 || totalInches > 98) return 'Please enter a height between 3 ft 3 in and 8 ft 2 in.';
  return null;
}

export function validateWeight(raw: string, unit: 'kg' | 'lb'): string | null {
  const value = raw.trim();
  if (!value) return 'Please enter your weight.';
  if (!ONE_DECIMAL.test(value))
    return `Please enter your weight as a number, like ${unit === 'kg' ? '65 or 65.5' : '145 or 145.5'}.`;
  const n = parseDecimal(value);
  if (unit === 'kg' && (n < 25 || n > 300)) return 'Please enter a weight between 25 and 300 kg.';
  if (unit === 'lb' && (n < 55 || n > 660)) return 'Please enter a weight between 55 and 660 lbs.';
  return null;
}

export function validateBodyFat(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null; // optional
  if (!ONE_DECIMAL.test(value)) return 'Please enter body fat as a number, like 22.';
  const pct = parseDecimal(value);
  if (pct < 3 || pct > 60) return 'Body fat is usually between 3% and 60%. Please check the number.';
  return null;
}

export function validateAvoidFoods(raw: string): string | null {
  if (raw.trim().length > 200) return 'Please keep this under 200 characters.';
  return null;
}

export function requireChoice<T>(value: T | undefined | null): string | null {
  return value ? null : 'Please pick one to continue.';
}
