/** Profile sections that can be edited from Settings. Each matches an onboarding step key. */
export type EditableField =
  | 'name'
  | 'sex'
  | 'age'
  | 'height'
  | 'weight'
  | 'activity'
  | 'country'
  | 'body'
  | 'goal'
  | 'diet';

export const FIELD_LABELS: Record<EditableField, string> = {
  name: 'Name',
  sex: 'Sex',
  age: 'Age',
  height: 'Height',
  weight: 'Weight',
  activity: 'Activity level',
  country: 'Country',
  body: 'Body type',
  goal: 'Goal',
  diet: 'Food preferences',
};

export function isEditableField(value: unknown): value is EditableField {
  return typeof value === 'string' && value in FIELD_LABELS;
}
