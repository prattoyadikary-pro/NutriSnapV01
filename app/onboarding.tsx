import { useCallback, useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInLeft, SlideInRight, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { STEPS, INITIAL_DRAFT, buildProfile, visibleSteps } from '@/components/onboarding/steps';
import type { Draft } from '@/components/onboarding/types';
import { ProgressBar } from '@/components/ProgressBar';
import { TargetsSummary } from '@/components/TargetsSummary';
import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { hasIllustration, Illustration } from '@/components/ui/Illustration';
import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

export default function OnboardingScreen() {
  const { colors, spacing } = useTheme();
  const { saveProfile } = useProfile();
  const { reduced } = useMotion();
  /** Which way the questions slide: forward (from the right) or back. */
  const [direction, setDirection] = useState<1 | -1>(1);

  const [draft, setDraft] = useState<Draft>(INITIAL_DRAFT);
  const [stepKey, setStepKey] = useState(STEPS[0].key);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  /** After the last question: show the calculated targets before saving. */
  const [reviewing, setReviewing] = useState(false);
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
    setDirection(-1);
    if (reviewing) {
      setReviewing(false);
      return true;
    }
    if (index === 0) return false;
    setStepKey(steps[index - 1].key);
    return true;
  }, [index, steps, reviewing]);

  async function finish(finalDraft: Draft) {
    setSaving(true);
    setSaveError(null);
    try {
      // Saving flips the route guard in app/_layout.tsx, which opens the Today tab.
      await saveProfile(buildProfile(finalDraft));
    } catch {
      setSaveError("Sorry, we couldn't save your answers. Check your internet connection and try again.");
      setSaving(false);
    }
  }

  function advance(nextDraft: Draft) {
    // Recompute from the new draft: the goal decides whether the pace step exists.
    const next = visibleSteps(nextDraft)[index + 1];
    setDirection(1);
    if (next) setStepKey(next.key);
    else {
      haptic('success');
      setReviewing(true);
    }
  }

  function goNext() {
    if (step.validate(draft)) {
      haptic('warning');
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

  if (reviewing) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xs }}>
          <View style={{ minHeight: 28, justifyContent: 'center' }}>
            <ThemedText variant="caption" color="textMuted">
              All done!
            </ThemedText>
          </View>
          <ProgressBar progress={1} />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
          <Illustration name="success" loop={false} size={110} />
          <View style={{ gap: spacing.xs }}>
            <ThemedText variant="title">Your daily targets</ThemedText>
            <ThemedText color="textMuted">
              Here’s what we suggest for you, {draft.name.trim()}. You can change your details any time in
              Settings.
            </ThemedText>
          </View>
          <TargetsSummary input={buildProfile(draft)} explanationOpen celebrate />
        </ScrollView>
        <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs }}>
          {saveError ? (
            <ThemedText variant="caption" color="danger" style={{ textAlign: 'center' }}>
              {saveError}
            </ThemedText>
          ) : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button title="Back" variant="secondary" onPress={goBack} disabled={saving} style={{ flex: 1 }} />
            <Button
              title={saving ? 'Saving…' : "Let's start"}
              onPress={() => finish(draft)}
              disabled={saving}
              style={{ flex: 2 }}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const StepComponent = step.Component;
  const slideIn = reduced
    ? FadeIn.duration(180)
    : (direction === 1 ? SlideInRight : SlideInLeft).springify().damping(Springs.gentle.damping).stiffness(Springs.gentle.stiffness);
  const slideOut = reduced ? FadeOut.duration(120) : (direction === 1 ? SlideOutLeft : SlideOutRight).duration(200);
  const body = (
    <View style={{ gap: spacing.lg, flex: step.selfScrolling ? 1 : undefined }}>
      {hasIllustration(step.key) ? <Illustration name={step.key} size={step.selfScrolling ? 76 : 128} /> : null}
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

        {/* Question: keyed by step so each one slides in (fades with Reduce Motion). */}
        <Animated.View key={step.key} entering={slideIn} exiting={slideOut} style={{ flex: 1 }}>
          {step.selfScrolling ? (
            <View style={{ flex: 1, padding: spacing.lg, paddingBottom: 0 }}>{body}</View>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled">
              {body}
            </ScrollView>
          )}
        </Animated.View>

        {/* Footer: Back / Next */}
        <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {index > 0 ? <Button title="Back" variant="secondary" onPress={goBack} style={{ flex: 1 }} /> : null}
            <Button title={isLast ? 'See my targets' : 'Next'} onPress={goNext} style={{ flex: 2 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
