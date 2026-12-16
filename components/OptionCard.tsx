import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

type Props = {
  title: string;
  description?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Custom artwork shown instead of the icon. */
  art?: ReactNode;
  selected: boolean;
  onPress: () => void;
};

/** A tappable choice card. Shows a green border and check mark when selected. */
export function OptionCard({ title, description, icon, art, selected, onPress }: Props) {
  const { colors, radius, spacing } = useTheme();

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: spacing.md,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        opacity: pressed ? 0.85 : 1,
      })}>
      {art ??
        (icon ? (
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? colors.primary : colors.surfaceMuted,
            }}>
            <Ionicons name={icon} size={22} color={selected ? colors.onPrimary : colors.textMuted} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText variant="bodyStrong">{title}</ThemedText>
        {description ? (
          <ThemedText variant="caption" color="textMuted">
            {description}
          </ThemedText>
        ) : null}
      </View>
      <Ionicons
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={selected ? colors.primary : colors.border}
      />
    </Pressable>
  );
}
