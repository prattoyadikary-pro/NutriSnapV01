import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ReminderCard } from '@/components/progress/ReminderCard';
import { WeeklyIntakeChart } from '@/components/progress/WeeklyIntakeChart';
import { WeightChart } from '@/components/progress/WeightChart';
import { Screen } from '@/components/Screen';
import { SettingsButton } from '@/components/SettingsButton';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { useFoodLog } from '@/lib/foodLog';
import { joinOr, suggestFoods } from '@/lib/insights';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile, type Profile } from '@/lib/profile';
import { useIntakeHistory, useWeights } from '@/lib/progressData';
import {
  kgToLb,
  lbToKg,
  loggingStreak,
  losingTooFast,
  needsRecalculation,
  targetChanges,
  weeklyAverages,
  weightsInRange,
  type Range,
  type TargetChange,
} from '@/lib/progress';
import { useTheme } from '@/lib/useTheme';

export default function ProgressScreen() {
  const { colors, spacing } = useTheme();
  const { profile, saveProfile, resetProfile } = useProfile();
  const { meals } = useFoodLog();
  const { entries, loading, error, logWeight } = useWeights();
  // Reload the history when the meal log changes, so the streak and chart stay current.
  const intake = useIntakeHistory(meals);
  const [range, setRange] = useState<Range>('3m');
  const [changes, setChanges] = useState<TargetChange[] | null>(null);

  const today = useMemo(() => new Date(), []);
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);
  const streak = useMemo(() => loggingStreak([...intake.map((i) => i.day), ...meals.map((m) => m.day)], today), [intake, meals, today]);
  const weeks = useMemo(() => weeklyAverages(intake, 8, today), [intake, today]);
  const shown = useMemo(() => weightsInRange(entries, range, today), [entries, range, today]);
  const fast = useMemo(() => (profile ? losingTooFast(entries, profile.goal, today) : { tooFast: false }), [entries, profile, today]);

  if (!profile || !targets) return null;
  const unit = profile.weightUnit;
  const show = (kg: number) => `${(unit === 'lb' ? kgToLb(kg) : kg).toFixed(1)} ${unit}`;
  const latest = entries[entries.length - 1];

  async function onLogWeight(kg: number) {
    await logWeight(kg);
    if (profile && needsRecalculation(profile.weightKg, kg)) {
      const next: Profile = { ...profile, weightKg: Math.round(kg * 10) / 10 };
      await saveProfile(next);
      setChanges(targetChanges(calculateTargets(profile), calculateTargets(next)));
    }
  }

  return (
    <Screen title="Progress" subtitle="Your weight, habits and trends over time." action={<SettingsButton />}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Card style={{ flex: 1, gap: 2 }}>
          <ThemedText variant="label" color="textSubtle">
            Weight
          </ThemedText>
          <ThemedText variant="heading">{latest ? show(latest.weightKg) : show(profile.weightKg)}</ThemedText>
          <ThemedText variant="caption" color="textMuted">
            {profile.goalWeightKg !== undefined ? `Goal ${show(profile.goalWeightKg)}` : 'No goal set'}
          </ThemedText>
        </Card>
        <Card style={{ flex: 1, gap: 2 }}>
          <ThemedText variant="label" color="textSubtle">
            Streak
          </ThemedText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="flame" size={22} color={streak > 0 ? colors.warning : colors.textSubtle} />
            <ThemedText variant="heading">
              {streak} {streak === 1 ? 'day' : 'days'}
            </ThemedText>
          </View>
          <ThemedText variant="caption" color="textMuted">
            {streak === 0 ? 'Log a meal to start one' : 'in a row with meals logged'}
          </ThemedText>
        </Card>
      </View>

      {changes ? <TargetsChangedCard changes={changes} onDismiss={() => setChanges(null)} /> : null}

      {fast.tooFast ? <FastLossCard profile={profile} weeklyKg={fast.weeklyKg ?? 0} show={show} /> : null}

      <LogWeightCard unit={unit} lastKg={latest?.weightKg ?? profile.weightKg} onSave={onLogWeight} />

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="subheading">Weight</ThemedText>
        {loading ? (
          <ActivityIndicator style={{ marginVertical: spacing.lg }} />
        ) : error ? (
          <ThemedText color="danger">{error}</ThemedText>
        ) : (
          <WeightChart entries={shown} goalKg={profile.goalWeightKg} unit={unit} range={range} onRangeChange={setRange} />
        )}
        <GoalWeightField profile={profile} onSave={(goalWeightKg) => saveProfile({ ...profile, goalWeightKg })} />
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="subheading">Average daily intake by week</ThemedText>
        <WeeklyIntakeChart weeks={weeks} calorieTarget={targets.calories} proteinTarget={targets.proteinG} />
      </Card>

      <ReminderCard />

      {/* Development only: lets you run onboarding again without reinstalling. */}
      {__DEV__ ? (
        <Button title="Reset onboarding (dev)" variant="secondary" icon="refresh" onPress={resetProfile} style={{ marginTop: spacing.lg }} />
      ) : null}
    </Screen>
  );
}

function parseWeight(text: string, unit: 'kg' | 'lb'): number | null {
  const n = Number(text.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  const kg = unit === 'lb' ? lbToKg(n) : n;
  return kg >= 24 && kg <= 305 ? kg : null;
}

function LogWeightCard({ unit, lastKg, onSave }: { unit: 'kg' | 'lb'; lastKg: number; onSave: (kg: number) => Promise<void> }) {
  const { spacing } = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function save() {
    const kg = parseWeight(text, unit);
    if (kg === null) {
      setMessage({ text: `Enter a weight between ${unit === 'lb' ? '53 and 672 lb' : '24 and 305 kg'}.`, error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await onSave(kg);
      setText('');
      setMessage({ text: "Saved today's weight.", error: false });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "Couldn't save. Please try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <ThemedText variant="subheading">Log today&apos;s weight</ThemedText>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <TextField
            value={text}
            onChangeText={(t) => {
              setText(t);
              setMessage(null);
            }}
            placeholder={(unit === 'lb' ? kgToLb(lastKg) : lastKg).toFixed(1)}
            keyboardType="decimal-pad"
            suffix={unit}
            accessibilityLabel={`Weight in ${unit === 'lb' ? 'pounds' : 'kilograms'}`}
            returnKeyType="done"
            onSubmitEditing={save}
          />
        </View>
        <Button title={busy ? 'Saving…' : 'Save'} icon="checkmark" disabled={busy || !text.trim()} onPress={save} />
      </View>
      {message ? (
        <ThemedText variant="caption" color={message.error ? 'danger' : 'success'} accessibilityLiveRegion="polite">
          {message.text}
        </ThemedText>
      ) : null}
    </Card>
  );
}

function GoalWeightField({ profile, onSave }: { profile: Profile; onSave: (kg: number) => Promise<void> }) {
  const { spacing } = useTheme();
  const unit = profile.weightUnit;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <Button
        title={profile.goalWeightKg !== undefined ? 'Change goal weight' : 'Set a goal weight'}
        icon="flag-outline"
        variant="secondary"
        onPress={() => {
          setText(profile.goalWeightKg !== undefined ? (unit === 'lb' ? kgToLb(profile.goalWeightKg) : profile.goalWeightKg).toFixed(1) : '');
          setEditing(true);
        }}
      />
    );
  }
  async function save() {
    const kg = parseWeight(text, unit);
    if (kg === null) {
      setError('Enter a realistic weight.');
      return;
    }
    try {
      await onSave(Math.round(kg * 10) / 10);
      setEditing(false);
      setError(null);
    } catch {
      setError("Couldn't save. Please try again.");
    }
  }
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <TextField
          label="Goal weight"
          value={text}
          onChangeText={setText}
          keyboardType="decimal-pad"
          suffix={unit}
          error={error}
          autoFocus
          onSubmitEditing={save}
        />
      </View>
      <View style={{ paddingTop: 28 }}>
        <Button title="Save" onPress={save} />
      </View>
    </View>
  );
}

function TargetsChangedCard({ changes, onDismiss }: { changes: TargetChange[]; onDismiss: () => void }) {
  const { spacing } = useTheme();
  return (
    <Card tone="tinted" style={{ gap: spacing.sm }}>
      <ThemedText variant="subheading">Your targets were updated</ThemedText>
      <ThemedText color="textMuted">
        Your weight changed by more than 2 kg, so we recalculated your daily targets from your new weight.
      </ThemedText>
      {changes.length === 0 ? (
        <ThemedText color="textMuted">Your targets stayed the same.</ThemedText>
      ) : (
        changes.map((c) => (
          <View key={c.label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <ThemedText>{c.label}</ThemedText>
            <ThemedText variant="bodyStrong">
              {Math.round(c.before).toLocaleString('en-US')} → {Math.round(c.after).toLocaleString('en-US')} {c.unit}
            </ThemedText>
          </View>
        ))
      )}
      <Button title="Got it" variant="secondary" onPress={onDismiss} />
    </Card>
  );
}

function FastLossCard({ profile, weeklyKg, show }: { profile: Profile; weeklyKg: number; show: (kg: number) => string }) {
  const { colors, spacing } = useTheme();
  const foods = suggestFoods('protein', profile.countryCode, profile.diet, profile.avoidFoods, 3);
  return (
    <Card tone="tinted" style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Ionicons name="heart-outline" size={20} color={colors.primary} />
        <ThemedText variant="subheading">Go a little easier on yourself</ThemedText>
      </View>
      <ThemedText color="textMuted">
        You&apos;ve lost about {show(weeklyKg)} a week for the last two weeks. That&apos;s faster than the roughly 1% of body
        weight a week we recommend, and losing quickly can cost muscle and energy. Try eating a bit more, for example an extra
        snack{foods.length ? ` with ${joinOr(foods)}` : ''}. Slow and steady progress is easier to keep.
      </ThemedText>
    </Card>
  );
}
