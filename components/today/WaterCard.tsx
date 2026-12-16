import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { GLASS_ML, glassesForGoal, useWater } from '@/lib/water';
import { useTheme } from '@/lib/useTheme';

/** Glasses of water for a day, with +1 / −1 buttons. */
export function WaterCard({ day, goalMl }: { day: string; goalMl: number }) {
  const { colors, spacing, radius } = useTheme();
  const { glasses, error, addGlass, removeGlass } = useWater(day);
  const goal = glassesForGoal(goalMl);
  const icons = Math.max(goal, glasses);

  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <ThemedText variant="subheading">Water</ThemedText>
          <ThemedText variant="caption" color="textMuted">
            {glasses} of {goal} glasses · {((glasses * GLASS_ML) / 1000).toFixed(2).replace(/0$/, '')} L of{' '}
            {(goalMl / 1000).toFixed(1)} L
          </ThemedText>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove a glass of water"
            disabled={glasses === 0}
            onPress={removeGlass}
            hitSlop={6}
            style={({ pressed }) => ({
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surfaceMuted,
              opacity: glasses === 0 ? 0.4 : pressed ? 0.6 : 1,
            })}>
            <Ionicons name="remove" size={20} color={colors.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a glass of water"
            onPress={addGlass}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 40,
              paddingHorizontal: spacing.sm,
              borderRadius: radius.pill,
              backgroundColor: colors.primary,
              opacity: pressed ? 0.8 : 1,
            })}>
            <Ionicons name="add" size={18} color={colors.onPrimary} />
            <ThemedText variant="bodyStrong" style={{ color: colors.onPrimary }}>
              1 glass
            </ThemedText>
          </Pressable>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} importantForAccessibility="no-hide-descendants">
        {Array.from({ length: icons }, (_, i) => (
          <Ionicons
            key={i}
            name={i < glasses ? 'water' : 'water-outline'}
            size={22}
            color={i < glasses ? colors.protein : colors.textSubtle}
          />
        ))}
      </View>
      {error ? (
        <ThemedText variant="caption" color="danger">
          {error}
        </ThemedText>
      ) : null}
    </Card>
  );
}
