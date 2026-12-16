import type { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { OptionCard } from '@/components/OptionCard';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

export type Choice<T extends string> = {
  value: T;
  title: string;
  description?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  art?: ReactNode;
};

type Props<T extends string> = {
  choices: Choice<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  error?: string | null;
};

/** A vertical list of single-select option cards with an error line. */
export function ChoiceList<T extends string>({ choices, value, onChange, error }: Props<T>) {
  const { spacing } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
      {choices.map((c) => (
        <OptionCard
          key={c.value}
          title={c.title}
          description={c.description}
          icon={c.icon}
          art={c.art}
          selected={value === c.value}
          onPress={() => onChange(c.value)}
        />
      ))}
      {error ? (
        <ThemedText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}
