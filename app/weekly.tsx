import { useMemo } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { Button } from '@/components/Button';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { useFoodLog } from '@/lib/foodLog';
import { joinOr, suggestFoods } from '@/lib/insights';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';
import { summarizeWeek, type Shortfall } from '@/lib/weekly';

const SHORTFALL_LABEL: Record<Shortfall, string> = { protein: 'Protein', fibre: 'Fibre', calories: 'Calories' };

/** The last 7 days: averages, days on target and the most common gap. */
export default function WeeklyScreen() {
  const { colors, spacing, radius } = useTheme();
  const { profile } = useProfile();
  const { meals, loading, error, refresh } = useFoodLog();
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);
  const summary = useMemo(() => (targets ? summarizeWeek(meals, targets, new Date()) : null), [meals, targets]);

  if (!targets || !summary) return null;
  if (loading && meals.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator accessibilityLabel="Loading" />
      </View>
    );
  }
  if (error && meals.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.md, backgroundColor: colors.background }}>
        <ThemedText color="danger" style={{ textAlign: 'center' }}>
          {error}
        </ThemedText>
        <Button title="Try again" icon="refresh" variant="secondary" onPress={refresh} />
      </View>
    );
  }

  const maxKcal = Math.max(targets.calories * 1.3, ...summary.days.map((d) => d.totals.calories));
  const tip = (() => {
    if (!summary.shortfall) return null;
    const { key } = summary.shortfall;
    if (key === 'calories') return 'Regular meals help: try not to skip breakfast or lunch.';
    const foods = suggestFoods(key, profile?.countryCode, profile?.diet, profile?.avoidFoods, 4);
    return foods.length ? `Easy ways to add more: ${joinOr(foods)}.` : null;
  })();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md + 4, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <ThemedText color="textMuted">
        The last 7 days. Averages count only the {summary.loggedDays === 1 ? 'day' : 'days'} you logged meals (
        {summary.loggedDays} of 7).
      </ThemedText>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Stat label="Avg calories" value={summary.loggedDays ? summary.avgCalories.toLocaleString('en-US') : '–'} unit={`of ${targets.calories} kcal`} />
        <Stat label="Avg protein" value={summary.loggedDays ? String(summary.avgProteinG) : '–'} unit={`of ${targets.proteinG} g`} />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Stat label="Days on target" value={`${summary.daysOnTarget}`} unit="calories within 10%" />
        <Stat
          label="Most common gap"
          value={summary.shortfall ? SHORTFALL_LABEL[summary.shortfall.key] : 'None'}
          unit={summary.shortfall ? `low on ${summary.shortfall.days} ${summary.shortfall.days === 1 ? 'day' : 'days'}` : 'nicely done'}
        />
      </View>

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="subheading">Calories by day</ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 140, gap: spacing.xs }}>
          {summary.days.map((d) => {
            const date = new Date(`${d.day}T12:00:00`);
            const h = d.logged ? Math.max(4, (d.totals.calories / maxKcal) * 120) : 4;
            return (
              <View
                key={d.day}
                accessible
                accessibilityLabel={`${date.toLocaleDateString(undefined, { weekday: 'long' })}: ${
                  d.logged ? `${d.totals.calories} kcal${d.onTarget ? ', on target' : ''}` : 'nothing logged'
                }`}
                style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <View
                  style={{
                    width: '70%',
                    height: h,
                    borderRadius: radius.sm,
                    backgroundColor: !d.logged ? colors.surfaceMuted : d.onTarget ? colors.primary : colors.carbs,
                  }}
                />
                <ThemedText variant="caption" color="textMuted">
                  {date.toLocaleDateString(undefined, { weekday: 'narrow' })}
                </ThemedText>
              </View>
            );
          })}
        </View>
        <ThemedText variant="caption" color="textSubtle">
          Green: within 10% of your {targets.calories} kcal target. Orange: outside it. Grey: nothing logged.
        </ThemedText>
      </Card>

      {summary.shortfall ? (
        <Card tone="tinted" style={{ gap: spacing.xs }}>
          <ThemedText variant="subheading">Something to focus on</ThemedText>
          <ThemedText color="textMuted">
            {SHORTFALL_LABEL[summary.shortfall.key]} was below 90% of your target on {summary.shortfall.days} of{' '}
            {summary.loggedDays} logged days. {tip}
          </ThemedText>
        </Card>
      ) : summary.loggedDays > 0 ? (
        <Card tone="tinted">
          <ThemedText>You met your protein, fibre and calorie targets on every logged day. Great week!</ThemedText>
        </Card>
      ) : (
        <Card tone="tinted">
          <ThemedText>Log a few meals this week and your summary will show up here.</ThemedText>
        </Card>
      )}
      <ThemedText variant="caption" color="textMuted">
        Summaries use estimated nutrition and are general guidance, not medical advice.
      </ThemedText>
    </ScrollView>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ flex: 1, padding: spacing.md, gap: 2 }}>
      <ThemedText variant="caption" color="textMuted">
        {label}
      </ThemedText>
      <ThemedText variant="heading">{value}</ThemedText>
      <ThemedText variant="caption" color="textSubtle">
        {unit}
      </ThemedText>
    </Card>
  );
}
