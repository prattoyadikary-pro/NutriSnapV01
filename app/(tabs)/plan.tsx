import { View } from 'react-native';

import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

const meals = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

export default function PlanScreen() {
  const { colors, spacing } = useTheme();

  return (
    <Screen title="Plan" subtitle="Build your meals for the week ahead.">
      <Card>
        <ThemedText variant="label" color="textSubtle">
          Today’s plan
        </ThemedText>
        {meals.map((meal, i) => (
          <View
            key={meal}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: spacing.xs,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: colors.border,
            }}>
            <ThemedText variant="bodyStrong">{meal}</ThemedText>
            <ThemedText color="textSubtle">Not planned</ThemedText>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
