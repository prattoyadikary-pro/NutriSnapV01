import { useCallback, useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { STEPS, INITIAL_DRAFT, buildProfile, visibleSteps } from '@/components/onboarding/steps';
import type { Draft } from '@/components/onboarding/types';
import { ProgressBar } from '@/components/ProgressBar';
import { ThemedText } from '@/components/ThemedText';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

export default function OnboardingScreen() {
  const { colors, spacing } = useTheme();
  const { saveProfile } = useProfile();

  const [draft, setDraft] = useState<Draft>(INITIAL_DRAFT);
  const [stepKey, setStepKey] = useState(STEPS[0].key);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const steps = visibleSteps(draft);
  const index = Math.max(0, steps.findIndex((s) => s.key === stepKey));
  const step = steps[index];
  const isLast = index === steps.length - 1;
  const error = touched[step.key] ? step.validate(draft) : null;

  const update = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);
  const touch = useCallback(() => setTouched((t) => ({ ...t, [step.key]: true })), [step.key]);

  const goBack = useCallback(() => {
    if (index === 0) return false;
    setStepKey(steps[index - 1].key);
    return true;
  }, [index, steps]);

  async function finish(finalDraft: Draft) {
    setSaving(true);
    setSaveError(null);
    try {
      // Saving flips the route guard in app/_layout.tsx, which opens the Today tab.
      await saveProfile(buildProfile(finalDraft));
    } catch {
      setSaveError("Sorry, we couldn't save your answers. Please try again.");
      setSaving(false);
    }
  }

  function advance(nextDraft: Draft) {
    if (isLast) {
      finish(nextDraft);
    } else {
      // Recompute from the new draft: the goal decides whether the pace step exists.
      const next = visibleSteps(nextDraft)[index + 1];
      if (next) setStepKey(next.key);
      else finish(nextDraft);
    }
  }

  function goNext() {
    if (step.validate(draft)) {
      touch();
      return;
    }
    advance(draft);
  }

  function skip() {
    if (!step.skip) return;
    const next = { ...draft, ...step.skip };
    setDraft(next);
    advance(next);
  }

  // Android hardware back button goes to the previous question.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);

  const StepComponent = step.Component;
  const body = (
    <View style={{ gap: spacing.lg, flex: step.selfScrolling ? 1 : undefined }}>
      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="title">{step.title(draft)}</ThemedText>
        {step.subtitle ? <ThemedText color="textMuted">{step.subtitle}</ThemedText> : null}
      </View>
      <StepComponent draft={draft} update={update} error={error} touch={touch} submit={goNext} />
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Header: progress */}
        <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28 }}>
            <ThemedText variant="caption" color="textMuted">
              Step {index + 1} of {steps.length}
            </ThemedText>
            {step.skip ? (
              <Pressable accessibilityRole="button" onPress={skip} hitSlop={12}>
                <ThemedText variant="bodyStrong" color="primary">
                  Skip
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
          <ProgressBar progress={(index + 1) / steps.length} />
        </View>

        {/* Question */}
        {step.selfScrolling ? (
          <View style={{ flex: 1, padding: spacing.lg, paddingBottom: 0 }}>{body}</View>
        ) : (
          <ScrollView
            key={step.key}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: spacing.lg }}
            keyboardShouldPersistTaps="handled">
            {body}
          </ScrollView>
        )}

        {/* Footer: Back / Next */}
        <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs }}>
          {saveError ? (
            <ThemedText variant="caption" color="danger" style={{ textAlign: 'center' }}>
              {saveError}
            </ThemedText>
          ) : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {index > 0 ? (
              <Button title="Back" variant="secondary" onPress={goBack} disabled={saving} style={{ flex: 1 }} />
            ) : null}
            <Button
              title={isLast ? (saving ? 'Saving…' : 'Finish') : 'Next'}
              onPress={goNext}
              disabled={saving}
              style={{ flex: 2 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
