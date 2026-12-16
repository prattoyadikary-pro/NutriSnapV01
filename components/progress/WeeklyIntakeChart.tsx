import { useState } from 'react';
import { View } from 'react-native';
import { BarChart } from 'react-native-gifted-charts';

import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import type { WeekAverage } from '@/lib/progress';
import { useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = { weeks: WeekAverage[]; calorieTarget: number; proteinTarget: number };

/** Average daily calories or protein per week, with the daily target as a dashed line. */
export function WeeklyIntakeChart({ weeks, calorieTarget, proteinTarget }: Props) {
  const { colors, spacing, typography } = useTheme();
  const { reduced } = useMotion();
  const { t } = useI18n();
  const [metric, setMetric] = useState<'calories' | 'protein'>('calories');
  const [width, setWidth] = useState(0);

  const isCal = metric === 'calories';
  const target = isCal ? calorieTarget : proteinTarget;
  const values = weeks.map((w) => (isCal ? w.calories : w.proteinG));
  const max = Math.max(target * 1.25, ...values);
  const step = isCal ? 500 : 25;
  const top = Math.ceil(max / step) * step;
  const yAxisWidth = isCal ? 44 : 32;
  const chartWidth = Math.max(0, width - yAxisWidth - 16);
  const barWidth = Math.max(8, Math.min(28, chartWidth / weeks.length - 10));
  const gap = weeks.length > 0 ? Math.max(4, (chartWidth - barWidth * weeks.length - 10) / weeks.length) : 8;

  const data = weeks.map((w, i) => ({
    value: values[i],
    label: i % 2 === weeks.length % 2 ? '' : w.label,
    frontColor: w.loggedDays === 0 ? colors.surfaceMuted : isCal ? colors.primary : colors.protein,
  }));

  return (
    <View style={{ gap: spacing.sm }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Chip role="radio" label={t('nutrient.calories')} selected={isCal} onPress={() => setMetric('calories')} style={{ flex: 1, alignItems: 'center' }} />
        <Chip role="radio" label={t('nutrient.protein')} selected={!isCal} onPress={() => setMetric('protein')} style={{ flex: 1, alignItems: 'center' }} />
      </View>
      {width > 0 ? (
        <View
          accessible
          accessibilityLabel={`Average daily ${metric} per week: ${weeks
            .map((w, i) => `week of ${w.label}: ${w.loggedDays ? `${values[i]}${isCal ? ' kcal' : ' g'}` : 'nothing logged'}`)
            .join('; ')}. Target ${target}${isCal ? ' kcal' : ' g'}.`}>
          <BarChart
            data={data}
            width={chartWidth}
            height={160}
            maxValue={top}
            noOfSections={4}
            barWidth={barWidth}
            spacing={gap}
            initialSpacing={8}
            barBorderRadius={4}
            disableScroll
            // Draws itself on load and when the data changes (static with Reduce Motion).
            isAnimated={!reduced}
            animationDuration={900}
            yAxisLabelWidth={yAxisWidth}
            showReferenceLine1
            referenceLine1Position={target}
            referenceLine1Config={{ color: colors.success, dashWidth: 6, dashGap: 6, thickness: 2 }}
            rulesColor={colors.border}
            yAxisColor={colors.border}
            xAxisColor={colors.border}
            yAxisTextStyle={{ color: colors.textMuted, fontSize: typography.caption.fontSize }}
            xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: typography.caption.fontSize }}
          />
        </View>
      ) : null}
      <ThemedText variant="caption" color="textMuted">
        Average per logged day, by week (Monday start). Dashed line: your daily target of {target.toLocaleString('en-US')}
        {isCal ? ' kcal' : ' g'}. Grey: nothing logged.
      </ThemedText>
    </View>
  );
}
