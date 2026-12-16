/**
 * "Today's insights": simple rule-based messages about the day's eating (no AI, so free and instant).
 * Pure functions only (unit-tested). Tone: kind and practical, never judging food or the user.
 */
import type { Totals } from '@/lib/meals';
import type { Diet } from '@/lib/profile';

export type InsightKind = 'positive' | 'tip' | 'note';

export type Insight = {
  id: 'nothing-logged' | 'calories-low' | 'calories-high' | 'protein-low' | 'fibre-low' | 'fat-high' | 'carbs-high' | 'good-day' | 'on-track';
  kind: InsightKind;
  title: string;
  message: string;
};

export type DayTargets = { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number };

export type InsightInput = {
  totals: Totals;
  targets: DayTargets;
  mealCount: number;
  /** Current time (used for "by evening" rules on today). */
  now: Date;
  /** true for a past day: judge the whole day instead of "so far". */
  dayComplete: boolean;
  countryCode?: string | null;
  diet?: Diet;
  /** Free text from onboarding, e.g. "fish, peanuts". */
  avoidFoods?: string;
};

// ---------------------------------------------------------------------------
// Food suggestions by country and diet
// ---------------------------------------------------------------------------
type FoodTag = 'meat' | 'fish' | 'egg' | 'dairy' | 'plant';
type Suggestion = { name: string; tag: FoodTag };

const PROTEIN_FOODS: Record<string, Suggestion[]> = {
  BD: [
    { name: 'eggs', tag: 'egg' },
    { name: 'dal', tag: 'plant' },
    { name: 'chicken', tag: 'meat' },
    { name: 'fish', tag: 'fish' },
    { name: 'doi (yogurt)', tag: 'dairy' },
    { name: 'chola (chickpeas)', tag: 'plant' },
    { name: 'milk', tag: 'dairy' },
    { name: 'peanuts', tag: 'plant' },
  ],
  IN: [
    { name: 'eggs', tag: 'egg' },
    { name: 'dal', tag: 'plant' },
    { name: 'paneer', tag: 'dairy' },
    { name: 'chicken', tag: 'meat' },
    { name: 'curd', tag: 'dairy' },
    { name: 'chana', tag: 'plant' },
    { name: 'fish', tag: 'fish' },
    { name: 'soya chunks', tag: 'plant' },
  ],
  PK: [
    { name: 'eggs', tag: 'egg' },
    { name: 'daal', tag: 'plant' },
    { name: 'chicken', tag: 'meat' },
    { name: 'dahi (yogurt)', tag: 'dairy' },
    { name: 'chana', tag: 'plant' },
    { name: 'fish', tag: 'fish' },
    { name: 'milk', tag: 'dairy' },
  ],
  default: [
    { name: 'eggs', tag: 'egg' },
    { name: 'lentils', tag: 'plant' },
    { name: 'chicken', tag: 'meat' },
    { name: 'fish', tag: 'fish' },
    { name: 'yogurt', tag: 'dairy' },
    { name: 'beans', tag: 'plant' },
    { name: 'tofu', tag: 'plant' },
  ],
};

const FIBRE_FOODS: Record<string, Suggestion[]> = {
  BD: [
    { name: 'shak (leafy greens)', tag: 'plant' },
    { name: 'mixed vegetables', tag: 'plant' },
    { name: 'dal', tag: 'plant' },
    { name: 'guava', tag: 'plant' },
    { name: 'red rice', tag: 'plant' },
    { name: 'a banana or an apple', tag: 'plant' },
  ],
  IN: [
    { name: 'sabzi', tag: 'plant' },
    { name: 'dal', tag: 'plant' },
    { name: 'guava', tag: 'plant' },
    { name: 'whole-wheat roti', tag: 'plant' },
    { name: 'salad', tag: 'plant' },
    { name: 'fruit', tag: 'plant' },
  ],
  PK: [
    { name: 'sabzi', tag: 'plant' },
    { name: 'daal', tag: 'plant' },
    { name: 'whole-wheat roti', tag: 'plant' },
    { name: 'salad', tag: 'plant' },
    { name: 'fruit', tag: 'plant' },
  ],
  default: [
    { name: 'vegetables', tag: 'plant' },
    { name: 'fruit', tag: 'plant' },
    { name: 'lentils', tag: 'plant' },
    { name: 'beans', tag: 'plant' },
    { name: 'oats', tag: 'plant' },
    { name: 'whole-grain bread', tag: 'plant' },
  ],
};

const EASY_MEALS: Record<string, string> = {
  BD: 'rice with dal and a vegetable or fish curry',
  IN: 'dal, rice or roti and a sabzi',
  PK: 'roti with daal and a salan',
  default: 'a plate with a protein food, a grain and some vegetables',
};

const STARCH: Record<string, string> = {
  BD: 'rice',
  IN: 'rice or roti',
  PK: 'roti or rice',
  default: 'bread, rice or pasta',
};

const EXCLUDED: Record<Diet, FoodTag[]> = {
  nonveg: [],
  halal: [],
  vegetarian: ['meat', 'fish'],
  vegan: ['meat', 'fish', 'egg', 'dairy'],
};

function avoidTokens(avoidFoods?: string): string[] {
  return (avoidFoods ?? '')
    .toLowerCase()
    .split(/[,;/\n]| and /)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
}

function listFor(table: Record<string, Suggestion[]>, countryCode?: string | null): Suggestion[] {
  return table[(countryCode ?? '').toUpperCase()] ?? table.default;
}

/** Foods to suggest for a nutrient, matching the user's country and diet, minus foods they avoid. */
export function suggestFoods(
  nutrient: 'protein' | 'fibre',
  countryCode?: string | null,
  diet: Diet = 'nonveg',
  avoidFoods?: string,
  max = 5,
): string[] {
  const excluded = EXCLUDED[diet] ?? [];
  const avoid = avoidTokens(avoidFoods);
  const list = listFor(nutrient === 'protein' ? PROTEIN_FOODS : FIBRE_FOODS, countryCode);
  return list
    .filter((s) => !excluded.includes(s.tag))
    .filter((s) => !avoid.some((a) => s.name.toLowerCase().includes(a) || a.includes(s.name.toLowerCase())))
    .slice(0, max)
    .map((s) => s.name);
}

/** "a, b, c or d" */
export function joinOr(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const roundTo5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
const kcal = (n: number) => Math.round(n).toLocaleString('en-US');

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
/** Hour after which "by evening" rules apply, and after which a very low intake is worth a reminder. */
export const EVENING_HOUR = 17;
export const LATE_HOUR = 19;

export function buildInsights(input: InsightInput): Insight[] {
  const { totals, targets, mealCount, dayComplete, countryCode, diet = 'nonveg', avoidFoods } = input;
  const hour = dayComplete ? 24 : input.now.getHours() + input.now.getMinutes() / 60;
  const country = (countryCode ?? '').toUpperCase();
  const evening = hour >= EVENING_HOUR;
  const late = hour >= LATE_HOUR;
  const out: Insight[] = [];

  if (mealCount === 0) {
    if (dayComplete) {
      out.push({ id: 'nothing-logged', kind: 'note', title: 'No meals logged', message: 'Nothing was logged on this day.' });
    } else if (late) {
      out.push({
        id: 'nothing-logged',
        kind: 'note',
        title: 'Nothing logged yet today',
        message: `If you've eaten, add it so your totals are right. If not, try to have a proper meal soon, like ${EASY_MEALS[country] ?? EASY_MEALS.default}.`,
      });
    }
    return out;
  }

  const ratio = (eaten: number, target: number) => (target > 0 ? eaten / target : 1);
  const cal = ratio(totals.calories, targets.calories);
  const protein = ratio(totals.proteinG, targets.proteinG);
  const fibre = ratio(totals.fibreG, targets.fibreG);

  if (late && cal < 0.6) {
    out.push({
      id: 'calories-low',
      kind: 'tip',
      title: 'Remember to eat enough',
      message: dayComplete
        ? `This day ended at about ${kcal(totals.calories)} kcal, well under your ${kcal(targets.calories)} kcal target. Eating too little can leave you tired and hungry, so aim for regular meals.`
        : `You've had about ${kcal(totals.calories)} kcal so far, well under your ${kcal(targets.calories)} kcal target. Eating enough keeps your energy up. A balanced meal like ${EASY_MEALS[country] ?? EASY_MEALS.default} would help.`,
    });
  }

  if (cal > 1.15) {
    out.push({
      id: 'calories-high',
      kind: 'note',
      title: dayComplete ? 'Above target that day' : 'Above your target today',
      message: `${dayComplete ? 'That day was' : "You're"} about ${kcal(totals.calories - targets.calories)} kcal over your target. That's okay: one day doesn't undo your progress. Tip for tomorrow: start with a protein-rich breakfast and fill half your plate with vegetables.`,
    });
  }

  if (evening && protein < 0.7) {
    const more = roundTo5(targets.proteinG - totals.proteinG);
    const foods = suggestFoods('protein', country, diet, avoidFoods);
    out.push({
      id: 'protein-low',
      kind: 'tip',
      title: 'A little more protein',
      message: dayComplete
        ? `This day was about ${more} g short of your protein target.${foods.length ? ` Easy ways to add more: ${joinOr(foods)}.` : ''}`
        : `You need about ${more} g more protein.${foods.length ? ` Try ${joinOr(foods)}.` : ''}`,
    });
  }

  if (evening && fibre < 0.7) {
    const foods = suggestFoods('fibre', country, diet, avoidFoods);
    out.push({
      id: 'fibre-low',
      kind: 'tip',
      title: 'Room for more fibre',
      message: `Fibre is at ${Math.round(totals.fibreG)} g of your ${targets.fibreG} g target. Vegetables, fruit and lentils make it easy to add more${foods.length ? `: try ${joinOr(foods)}` : ''}.`,
    });
  }

  if (ratio(totals.fatG, targets.fatG) > 1.2) {
    out.push({
      id: 'fat-high',
      kind: 'note',
      title: 'Fat is a bit high',
      message: `Fat is at ${Math.round(totals.fatG)} g, above your ${targets.fatG} g target. That's fine now and then. Using a little less oil or ghee when cooking is an easy way to balance it.`,
    });
  }

  if (ratio(totals.carbsG, targets.carbsG) > 1.2) {
    out.push({
      id: 'carbs-high',
      kind: 'note',
      title: 'Carbs are a bit high',
      message: `Carbs are at ${Math.round(totals.carbsG)} g, above your ${targets.carbsG} g target. Next meal, a smaller portion of ${STARCH[country] ?? STARCH.default} with more vegetables and protein can balance it out.`,
    });
  }

  if (out.length === 0) {
    if ((evening || dayComplete) && cal >= 0.9 && cal <= 1.1 && protein >= 0.9) {
      out.push({
        id: 'good-day',
        kind: 'positive',
        title: dayComplete ? 'A well-balanced day' : 'Great balance today',
        message: dayComplete
          ? 'Calories and protein were right on target. Nicely done!'
          : "Your calories and protein are right where they should be. Keep it up!",
      });
    } else if (!dayComplete) {
      out.push({
        id: 'on-track',
        kind: 'positive',
        title: evening ? 'Looking good' : 'Good start',
        message: evening
          ? "Nothing to flag today. You're doing well."
          : "Keep logging your meals and we'll share tips as the day goes on.",
      });
    }
  }

  return out.map((i) => ({ ...i, message: capitalise(i.message) }));
}
