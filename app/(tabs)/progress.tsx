import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ReminderCard } from '@/components/progress/ReminderCard';
import { WeeklyIntakeChart } from '@/components/progress/WeeklyIntakeChart';
import { WeightChart } from '@/components/progress/WeightChart';
import { StreakFlame } from '@/components/progress/StreakFlame';
import { currentStreak } from '@/lib/motivation';
import { Screen } from '@/components/Screen';
import { SettingsButton } from '@/components/SettingsButton';
import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { Bone } from '@/components/ui/SkeletonLoader';
import { useFoodLog } from '@/lib/foodLog';
import { joinOr, suggestFoods } from '@/lib/insights';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile, type Profile } from '@/lib/profile';
import { useIntakeHistory, useWeights } from '@/lib/progressData';
import {
  goalWeightProblem,
  kgToLb,
  lbToKg,
  losingTooFast,
  needsRecalculation,
  targetChanges,
  weeklyAverages,
  weightsInRange,
  type Range,
  type TargetChange,
} from '@/lib/progress';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

export default function ProgressScreen() {
  const { spacing } = useTheme();
  const { t } = useI18n();
  const { profile, saveProfile, resetProfile } = useProfile();
  const { meals } = useFoodLog();
  const { entries, loading, error, logWeight } = useWeights();
  // Reload the history when the meal log changes, so the streak and chart stay current.
  const intake = useIntakeHistory(meals);
  const [range, setRange] = useState<Range>('3m');
  const [changes, setChanges] = useState<TargetChange[] | null>(null);

  const today = useMemo(() => new Date(), []);
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);
  // Same streak as Today: days with anything logged, with one free rest day per week.
  const streak = useMemo(() => currentStreak([...intake.map((i) => i.day), ...meals.map((m) => m.day)], today).days, [intake, meals, today]);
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
    <Screen title={t('progress.title')} subtitle={t('progress.subtitle')} action={<SettingsButton />}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Card index={1} style={{ flex: 1, gap: 2 }}>
          <ThemedText variant="label" color="textSubtle">
            {t('progress.weight')}
          </ThemedText>
          <ThemedText variant="heading">{latest ? show(latest.weightKg) : show(profile.weightKg)}</ThemedText>
          <ThemedText variant="caption" color="textMuted">
            {profile.goalWeightKg !== undefined ? t('progress.goal', { w: show(profile.goalWeightKg) }) : t('progress.noGoal')}
          </ThemedText>
        </Card>
        <Card index={2} style={{ flex: 1, gap: 2 }}>
          <ThemedText variant="label" color="textSubtle">
            {t('progress.streak')}
          </ThemedText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <StreakFlame streak={streak} size={24} />
            <ThemedText variant="heading">
              {t(streak === 1 ? 'progress.day' : 'progress.days', { n: streak })}
            </ThemedText>
          </View>
          <ThemedText variant="caption" color="textMuted">
            {streak === 0 ? t('progress.streakStart') : t('progress.streakOn')}
          </ThemedText>
        </Card>
      </View>

      {changes ? <TargetsChangedCard changes={changes} onDismiss={() => setChanges(null)} /> : null}

      {fast.tooFast ? <FastLossCard profile={profile} weeklyKg={fast.weeklyKg ?? 0} show={show} /> : null}

      <LogWeightCard unit={unit} lastKg={latest?.weightKg ?? profile.weightKg} onSave={onLogWeight} />

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="subheading">{t('progress.weight')}</ThemedText>
        {loading ? (
          <Bone height={180} />
        ) : error ? (
          <ThemedText color="danger">{error}</ThemedText>
        ) : (
          <WeightChart entries={shown} goalKg={profile.goalWeightKg} unit={unit} range={range} onRangeChange={setRange} />
        )}
        <GoalWeightField profile={profile} onSave={(goalWeightKg) => saveProfile({ ...profile, goalWeightKg })} />
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="subheading">{t('progress.intakeTitle')}</ThemedText>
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
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function save() {
    const kg = parseWeight(text, unit);
    if (kg === null) {
      setMessage({ text: t('progress.weightRange', { range: unit === 'lb' ? '53–672 lb' : '24–305 kg' }), error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await onSave(kg);
      setText('');
      setMessage({ text: t('progress.saved'), error: false });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "Couldn't save. Please try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <ThemedText variant="subheading">{t('progress.logToday')}</ThemedText>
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
        <Button title={busy ? t('common.saving') : t('common.save')} icon="checkmark" disabled={busy || !text.trim()} onPress={save} />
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
  const { t } = useI18n();
  const unit = profile.weightUnit;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (profile.age < 18) {
    return (
      <ThemedText variant="caption" color="textMuted">
        Weight goals are turned off for under-18s. Talk to a parent or doctor about a healthy weight for you.
      </ThemedText>
    );
  }
  if (!editing) {
    return (
      <Button
        title={profile.goalWeightKg !== undefined ? t('progress.changeGoal') : t('progress.setGoal')}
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
    const problem = goalWeightProblem(kg, profile.heightCm, profile.age);
    if (problem) {
      setError(problem);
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
          label={t('progress.goalWeight')}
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
        <Button title={t('common.save')} onPress={save} />
      </View>
    </View>
  );
}

function TargetsChangedCard({ changes, onDismiss }: { changes: TargetChange[]; onDismiss: () => void }) {
  const { spacing } = useTheme();
  const { t } = useI18n();
  return (
    <Card tone="tinted" style={{ gap: spacing.sm }}>
      <ThemedText variant="subheading">{t('progress.targetsUpdated')}</ThemedText>
      <ThemedText color="textMuted">
        {t('progress.targetsUpdatedText')}
      </ThemedText>
      {changes.length === 0 ? (
        <ThemedText color="textMuted">{t('progress.targetsSame')}</ThemedText>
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
      <Button title={t('common.gotIt')} variant="secondary" onPress={onDismiss} />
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
        snack{foods.length ? ` with ${joinOr(foods)}` : ''}. Slow and steady progress is easier to keep. If you have a medical
        condition or this keeps happening, please talk to a doctor.
      </ThemedText>
    </Card>
  );
}
