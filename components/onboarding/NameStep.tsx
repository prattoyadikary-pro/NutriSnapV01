import { TextField } from '@/components/TextField';

import type { StepProps } from './types';

export function NameStep({ draft, update, error, touch, submit }: StepProps) {
  return (
    <TextField
      autoFocus
      large
      value={draft.name}
      onChangeText={(name) => update({ name })}
      onBlur={touch}
      onSubmitEditing={submit}
      placeholder="Your first name"
      autoCapitalize="words"
      autoComplete="given-name"
      textContentType="givenName"
      returnKeyType="next"
      maxLength={60}
      error={error}
    />
  );
}
