import { useRef } from 'react';
import { type TextInputInstance, View } from 'react-native';

import { SegmentedControl } from '@/components/SegmentedControl';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import type { HeightUnit } from '@/lib/profile';
import { cmToFtIn, ftInToCm } from '@/lib/units';
import { useTheme } from '@/lib/useTheme';
import { parseDecimal, validateHeightCm, validateHeightFtIn } from '@/lib/validation';

import type { StepProps } from './types';

export function HeightStep({ draft, update, error, touch, submit }: StepProps) {
  const { spacing } = useTheme();
  const inchRef = useRef<TextInputInstance>(null);

  function switchUnit(unit: HeightUnit) {
    if (unit === draft.heightUnit) return;
    // Carry over a valid value so the user doesn't have to retype it.
    if (unit === 'ftin' && !validateHeightCm(draft.heightCm)) {
      const { ft, inch } = cmToFtIn(parseDecimal(draft.heightCm));
      update({ heightUnit: unit, heightFt: String(ft), heightIn: String(inch) });
    } else if (unit === 'cm' && !validateHeightFtIn(draft.heightFt, draft.heightIn)) {
      const cm = ftInToCm(Number(draft.heightFt), Number(draft.heightIn || 0));
      update({ heightUnit: unit, heightCm: String(Math.round(cm)) });
    } else {
      update({ heightUnit: unit });
    }
  }

  const digits = (t: string) => t.replace(/[^0-9]/g, '');

  return (
    <View style={{ gap: spacing.md }}>
      <SegmentedControl
        options={[
          { value: 'cm', label: 'cm' },
          { value: 'ftin', label: 'ft / in' },
        ]}
        value={draft.heightUnit}
        onChange={switchUnit}
      />

      {draft.heightUnit === 'cm' ? (
        <TextField
          key="cm"
          autoFocus
          large
          value={draft.heightCm}
          onChangeText={(t) => update({ heightCm: t.replace(/[^0-9.,]/g, '') })}
          onBlur={touch}
          onSubmitEditing={submit}
          placeholder="e.g. 165"
          keyboardType="decimal-pad"
          returnKeyType="next"
          maxLength={5}
          suffix="cm"
          error={error}
        />
      ) : (
        <View style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <TextField
                key="ft"
                autoFocus
                large
                value={draft.heightFt}
                onChangeText={(t) => {
                  const ft = digits(t);
                  update({ heightFt: ft });
                  if (ft.length === 1) inchRef.current?.focus();
                }}
                placeholder="5"
                keyboardType="number-pad"
                returnKeyType="next"
                onSubmitEditing={() => inchRef.current?.focus()}
                maxLength={1}
                suffix="ft"
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                ref={inchRef}
                large
                value={draft.heightIn}
                onChangeText={(t) => update({ heightIn: digits(t) })}
                onBlur={touch}
                onSubmitEditing={submit}
                placeholder="6"
                keyboardType="number-pad"
                returnKeyType="next"
                maxLength={2}
                suffix="in"
              />
            </View>
          </View>
          {error ? (
            <ThemedText variant="caption" color="danger" accessibilityLiveRegion="polite">
              {error}
            </ThemedText>
          ) : null}
        </View>
      )}

      {draft.heightUnit === 'cm' && !validateHeightCm(draft.heightCm) ? (
        <ThemedText variant="caption" color="textSubtle">
          That's about {(() => {
            const { ft, inch } = cmToFtIn(parseDecimal(draft.heightCm));
            return `${ft} ft ${inch} in`;
          })()}
        </ThemedText>
      ) : null}
      {draft.heightUnit === 'ftin' && !validateHeightFtIn(draft.heightFt, draft.heightIn) ? (
        <ThemedText variant="caption" color="textSubtle">
          That's about {Math.round(ftInToCm(Number(draft.heightFt), Number(draft.heightIn || 0)))} cm
        </ThemedText>
      ) : null}
    </View>
  );
}
