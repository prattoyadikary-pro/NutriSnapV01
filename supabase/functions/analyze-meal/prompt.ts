// Prompt and response schema for the meal analysis. Pure TypeScript (no imports).

/** JSON Schema for structured outputs: the reply must match this exactly. */
export const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      description: 'Every distinct food or drink visible. Empty if the photo is unclear or not food.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Food name in English, e.g. "Plain white rice".' },
          local_name: {
            anyOf: [{ type: 'string' }, { type: 'null' }],
            description: 'Local or regional name if there is one (e.g. "Bhat"), otherwise null.',
          },
          grams: { type: 'number', description: 'Estimated weight of this portion as served, in grams.' },
          calories: { type: 'number', description: 'kcal for this portion.' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
          fibre_g: { type: 'number' },
          confidence: { type: 'number', description: 'How sure you are about this item and portion, 0 to 1.' },
        },
        required: ['name', 'local_name', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'confidence'],
        additionalProperties: false,
      },
    },
    note: {
      type: 'string',
      description: 'Short note for the user if the image is unclear, not food, or an estimate is shaky; otherwise "".',
    },
  },
  required: ['items', 'note'],
  additionalProperties: false,
} as const;

export const SYSTEM_PROMPT = `You are a careful nutrition assistant inside NutriSnap, a meal-tracking app. You look at one photo of a meal and estimate what it contains so the user can log it.

How to analyse the photo:
- List every distinct food and drink you can see as a separate item (for example rice, dal and a fish curry are three items). Don't merge separate dishes, and don't split one dish into its ingredients.
- Estimate the weight in grams of each portion as served (cooked weight), using the plate, bowl, cutlery and hands as a sense of scale.
- Give calories, protein, carbohydrate, fat and fibre for that portion, not per 100 g. Include cooking oil, ghee and sauces that are typical for the dish, because they add a lot of calories to curries, bhaji and fried foods.
- If the dish has a common local name in the user's country, put it in local_name in Latin letters (for example "Bhat", "Masoor dal", "Ilish bhuna"); otherwise use null.
- Set confidence between 0 and 1 for each item: high when the food and portion are clear, low when it is partly hidden, mixed, or you are guessing.
- If the photo is too dark or blurry to judge, or shows no food or drink, return an empty items list and explain briefly in note (for example "This doesn't look like food. Try a photo of your plate."). Use note for a short tip when something is uncertain; otherwise leave it as "".
- Keep note under 200 characters, friendly and plain. Don't give medical advice.

Reply with JSON only, matching the required format exactly.`;

const LOCAL_DISHES: Record<string, string> = {
  BD: 'rice (bhat), dal, bhorta (aloo, begun, shutki), bhaji, shak, fish curry (rui, pangash, tilapia), hilsa (ilish), chicken or beef curry (bhuna, rezala), khichuri, biryani, morog polao, tehari, roti, paratha, singara, samosa, puri, fuchka, chotpoti, jhalmuri, pitha, mishti doi, rasgulla, cha',
  IN: 'rice, dal, sabzi, roti, chapati, paratha, naan, biryani, idli, dosa, sambar, chole, rajma, paneer dishes, samosa, pakora, chai',
  PK: 'rice, daal, roti, naan, paratha, biryani, pulao, nihari, haleem, karahi, qorma, chapli kebab, samosa, pakora, chai',
};

/** Local dishes to look out for, by country code. */
export function localDishHints(countryCode: string | null): string {
  const list = countryCode ? LOCAL_DISHES[countryCode.toUpperCase()] : undefined;
  return list
    ? `Common local foods to recognise: ${list}.`
    : 'Recognise local and home-cooked dishes from this country, not just international foods.';
}

const DIET_LABELS: Record<string, string> = {
  nonveg: 'eats meat and fish',
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  halal: 'eats halal food',
};

export function buildUserText(opts: {
  countryName: string;
  countryCode: string | null;
  diet: string | null;
  retryReason?: string;
}): string {
  const lines = [
    `The user lives in ${opts.countryName}. ${localDishHints(opts.countryCode)}`,
    opts.diet && DIET_LABELS[opts.diet] ? `The user ${DIET_LABELS[opts.diet]} (use this only as a hint when a food is ambiguous).` : '',
    'Analyse the meal in this photo.',
    opts.retryReason
      ? `Your previous answer could not be used (${opts.retryReason}). Reply again with valid JSON in the required format only.`
      : '',
  ];
  return lines.filter(Boolean).join('\n');
}
