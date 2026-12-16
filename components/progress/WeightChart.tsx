import { useState } from 'react';
import { View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';

import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { kgToLb, parseDay, type Range, type WeightEntry } from '@/lib/progress';
import type { WeightUnit } from '@/lib/profile';
import { useI18n, type StringKey } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

const RANGES: { value: Range; label: StringKey }[] = [
  { value: '1m', label: 'progress.range1m' },
  { value: '3m', label: 'progress.range3m' },
  { value: 'all', label: 'progress.rangeAll' },
];

type Props = {
  entries: WeightEntry[];
  goalKg?: number;
  unit: WeightUnit;
  range: Range;
  onRangeChange: (r: Range) => void;
};

/** Weight over time with a dashed goal line. */
export function WeightChart({ entries, goalKg, unit, range, onRangeChange }: Props) {
  const { colors, spacing, typography } = useTheme();
  const { reduced } = useMotion();
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  const conv = (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg);
  const values = entries.map((e) => conv(e.weightKg));
  const goal = goalKg !== undefined ? conv(goalKg) : undefined;

  // Plot relative to a base so the line isn't squashed at the top of a 0-based axis.
  const all = goal !== undefined ? [...values, goal] : values;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const step = unit === 'lb' ? 5 : 2;
  const base = Math.floor((min - step) / step) * step;
  const top = Math.ceil((max + step) / step) * step;
  const sections = 4;

  const fmt = (d: string) => parseDay(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const showLabel = (i: number) => i === 0 || i === entries.length - 1 || (entries.length > 6 && i === Math.floor(entries.length / 2));
  const data = entries.map((e, i) => ({ value: conv(e.weightKg) - base, label: showLabel(i) ? fmt(e.day) : '' }));
  const yAxisWidth = 36;
  const chartWidth = Math.max(0, width - yAxisWidth - 16);
  const spacingX = entries.length > 1 ? Math.max(4, (chartWidth - 20) / (entries.length - 1)) : chartWidth / 2;

  return (
    <View style={{ gap: spacing.sm }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
        {RANGES.map((r) => (
          <Chip
            key={r.value}
            role="radio"
            label={t(r.label)}
            selected={range === r.value}
            onPress={() => onRangeChange(r.value)}
            style={{ flex: 1, alignItems: 'center' }}
          />
        ))}
      </View>
      {entries.length === 0 ? (
        <ThemedText color="textMuted" style={{ paddingVertical: spacing.lg, textAlign: 'center' }}>
          {t('progress.noWeighIns')}
        </ThemedText>
      ) : width > 0 ? (
        <View
          accessible
          accessibilityLabel={`Weight chart: ${entries.length} weigh-ins from ${values[0].toFixed(1)} to ${values[values.length - 1].toFixed(1)} ${unit}${
            goal !== undefined ? `. Goal ${goal.toFixed(1)} ${unit}` : ''
          }`}>
          <LineChart
            data={data}
            data2={goal !== undefined ? entries.map(() => ({ value: goal - base })) : undefined}
            width={chartWidth}
            height={180}
            maxValue={top - base}
            noOfSections={sections}
            formatYLabel={(l) => String(Math.round(Number(l) + base))}
            yAxisLabelWidth={yAxisWidth}
            spacing={spacingX}
            initialSpacing={10}
            endSpacing={10}
            disableScroll
            // Draws itself on load and when the data changes (static with Reduce Motion).
            isAnimated={!reduced}
            animationDuration={900}
            onDataChangeAnimationDuration={500}
            color={colors.primary}
            thickness={3}
            curved
            areaChart
            startFillColor={colors.primary}
            endFillColor={colors.primary}
            startOpacity={0.22}
            endOpacity={0.01}
            dataPointsColor={colors.primary}
            hideDataPoints={entries.length > 40}
            color2={colors.success}
            thickness2={2}
            strokeDashArray2={[6, 6]}
            hideDataPoints2
            rulesColor={colors.border}
            yAxisColor={colors.border}
            xAxisColor={colors.border}
            yAxisTextStyle={{ color: colors.textMuted, fontSize: typography.caption.fontSize }}
            xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: typography.caption.fontSize, width: 60 }}
          />
          {goal !== undefined ? (
            <ThemedText variant="caption" color="textMuted" style={{ marginTop: spacing.xs }}>
              <ThemedText variant="caption" style={{ color: colors.success }}>
                - - -
              </ThemedText>{' '}
              Goal: {goal.toFixed(1)} {unit}
            </ThemedText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
