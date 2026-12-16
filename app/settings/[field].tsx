import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { PaceStep } from '@/components/onboarding/PaceStep';
import { buildProfile, profileToDraft, STEPS } from '@/components/onboarding/steps';
import type { Draft } from '@/components/onboarding/types';
import { ThemedText } from '@/components/ThemedText';
import { goalNeedsPace, useProfile } from '@/lib/profile';
import { FIELD_LABELS, isEditableField } from '@/lib/profileFields';
import { useTheme } from '@/lib/useTheme';
import { requireChoice } from '@/lib/validation';

/** Edit one part of the profile, reusing the onboarding step for that field. */
export default function EditFieldScreen() {
  const { colors, spacing } = useTheme();
  const { field } = useLocalSearchParams<{ field: string }>();
  const { profile, saveProfile } = useProfile();

  const [draft, setDraft] = useState<Draft | null>(() => (profile ? profileToDraft(profile) : null));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const step = STEPS.find((s) => s.key === field);
  if (!profile || !draft || !step || !isEditableField(field)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ThemedText color="textMuted">Nothing to edit here.</ThemedText>
      </View>
    );
  }

  // Changing the goal may need a pace too, so the goal screen shows both.
  const showPace = field === 'goal' && goalNeedsPace(draft.goal);
  const stepError = step.validate(draft);
  const paceError = showPace ? requireChoice(draft.pace) : null;

  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const touch = () => setTouched(true);

  async function save() {
    if (!draft || !profile) return;
    if (stepError || paceError) {
      touch();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await saveProfile({ ...buildProfile(draft), completedAt: profile.completedAt });
      router.back();
    } catch {
      setSaveError("Sorry, we couldn't save that. Check your internet connection and try again.");
      setSaving(false);
    }
  }

  const StepComponent = step.Component;
  const content = (
    <View style={{ gap: spacing.lg, flex: step.selfScrolling ? 1 : undefined }}>
      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="heading">{step.title(draft)}</ThemedText>
        {step.subtitle ? <ThemedText color="textMuted">{step.subtitle}</ThemedText> : null}
      </View>
      <StepComponent
        draft={draft}
        update={update}
        error={touched ? stepError : null}
        touch={touch}
        submit={save}
      />
      {showPace ? (
        <View style={{ gap: spacing.sm }}>
          <ThemedText variant="subheading">How fast?</ThemedText>
          <PaceStep draft={draft} update={update} error={touched ? paceError : null} touch={touch} submit={save} />
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: FIELD_LABELS[field] }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
        {step.selfScrolling ? (
          <View style={{ flex: 1, padding: spacing.lg, paddingBottom: 0 }}>{content}</View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: spacing.lg }}
            keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>
        )}
        <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs }}>
          {saveError ? (
            <ThemedText variant="caption" color="danger" style={{ textAlign: 'center' }}>
              {saveError}
            </ThemedText>
          ) : null}
          <Button title={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
