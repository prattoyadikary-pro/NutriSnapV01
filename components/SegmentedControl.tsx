import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** Pill-shaped toggle, e.g. cm / ft-in. */
export function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>) {
  const { colors, radius, spacing } = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        backgroundColor: colors.surfaceMuted,
        borderRadius: radius.pill,
        padding: 4,
        alignSelf: 'flex-start',
      }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={{
              paddingVertical: spacing.xs,
              paddingHorizontal: spacing.md,
              borderRadius: radius.pill,
              backgroundColor: active ? colors.primary : 'transparent',
            }}>
            <ThemedText variant="bodyStrong" style={{ color: active ? colors.onPrimary : colors.textMuted }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
