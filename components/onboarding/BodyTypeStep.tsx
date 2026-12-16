import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import type { BodyType } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

import { ChoiceList, type Choice } from './ChoiceList';
import type { StepProps } from './types';

/** Simple figure: the body icon stretched wider for each body type. */
function Figure({ width, muscle }: { width: number; muscle?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceMuted,
      }}>
      <Ionicons name="body" size={30} color={colors.primary} style={{ transform: [{ scaleX: width }] }} />
      {muscle ? (
        <Ionicons name="barbell" size={14} color={colors.text} style={{ position: 'absolute', bottom: 2, right: 2 }} />
      ) : null}
    </View>
  );
}

const choices: Choice<BodyType>[] = [
  { value: 'slim', title: 'Slim', description: 'Lean, with little visible fat', art: <Figure width={0.7} /> },
  { value: 'average', title: 'Average', description: 'Some fat around the middle', art: <Figure width={1} /> },
  { value: 'muscular', title: 'Muscular', description: 'Visible muscle, low body fat', art: <Figure width={1.15} muscle /> },
  { value: 'higher', title: 'Higher body fat', description: 'Carrying extra weight', art: <Figure width={1.4} /> },
];

export function BodyTypeStep({ draft, update, error, touch, submit }: StepProps) {
  const { colors, spacing } = useTheme();
  const hasPct = draft.bodyFat.trim() !== '';

  return (
    <View style={{ gap: spacing.md }}>
      <TextField
        label="Body fat % (if you know it)"
        value={draft.bodyFat}
        // Typing a % replaces any picked body type, and vice versa.
        onChangeText={(t) => update({ bodyFat: t.replace(/[^0-9.,]/g, ''), bodyType: undefined })}
        onBlur={touch}
        onSubmitEditing={submit}
        placeholder="e.g. 22"
        keyboardType="decimal-pad"
        returnKeyType="next"
        maxLength={4}
        suffix="%"
        error={error}
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <ThemedText variant="label" color="textSubtle">
          or pick the closest
        </ThemedText>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>

      <View style={{ opacity: hasPct ? 0.5 : 1 }}>
        <ChoiceList
          choices={choices}
          value={draft.bodyType}
          onChange={(bodyType) => update({ bodyType, bodyFat: '' })}
        />
      </View>
    </View>
  );
}
