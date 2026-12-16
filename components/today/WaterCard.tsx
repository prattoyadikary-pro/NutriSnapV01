import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { WaterGlass } from '@/components/today/WaterGlass';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useToast } from '@/components/ui/Toast';
import { GLASS_ML, glassesForGoal, useWater } from '@/lib/water';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

/** Glasses of water for a day: a glass that fills with a wave, and +1 / −1 buttons. */
export function WaterCard({ day, goalMl, index = 0 }: { day: string; goalMl: number; index?: number }) {
  const { colors, spacing, radius } = useTheme();
  const { t } = useI18n();
  const toast = useToast();
  const { glasses, error, addGlass, removeGlass } = useWater(day);
  const goal = glassesForGoal(goalMl);

  function add() {
    // Celebrate when a tap reaches the goal (never on load).
    if (glasses + 1 === goal) toast.show(t('water.goalReached'));
    addGlass();
  }

  return (
    <Card index={index} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('water.title')}
        accessibilityValue={{ min: 0, max: goal, now: Math.min(glasses, goal) }}>
        <WaterGlass level={goal > 0 ? glasses / goal : 0} />
      </View>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <ThemedText variant="subheading">{t('water.title')}</ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
          <AnimatedNumber value={glasses} variant="heading" color="water" fromZero={false} duration={400} />
          <ThemedText variant="caption" color="textMuted">
            / {goal}
          </ThemedText>
        </View>
        <ThemedText variant="caption" color="textMuted">
          {t('water.summary', {
            glasses,
            goal,
            litres: ((glasses * GLASS_ML) / 1000).toFixed(2).replace(/0$/, ''),
            goalLitres: (goalMl / 1000).toFixed(1),
          })}
        </ThemedText>
        <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: 2 }}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={t('water.removeA11y')}
            disabled={glasses === 0}
            onPress={removeGlass}
            hitSlop={6}
            pressScale={0.9}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surfaceMuted,
              opacity: glasses === 0 ? 0.4 : 1,
            }}>
            <Ionicons name="remove" size={20} color={colors.text} />
          </AnimatedPressable>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={t('water.addA11y')}
            onPress={add}
            haptic="medium"
            pressScale={0.94}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 44,
              paddingHorizontal: spacing.md,
              borderRadius: radius.pill,
              backgroundColor: colors.primary,
            }}>
            <Ionicons name="add" size={18} color={colors.onPrimary} />
            <ThemedText variant="bodyStrong" style={{ color: colors.onPrimary }}>
              {t('water.addGlass')}
            </ThemedText>
          </AnimatedPressable>
        </View>
        {error ? (
          <ThemedText variant="caption" color="danger">
            {error}
          </ThemedText>
        ) : null}
      </View>
    </Card>
  );
}
