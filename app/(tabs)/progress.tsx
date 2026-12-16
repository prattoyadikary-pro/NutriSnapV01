import { View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { SettingsButton } from '@/components/SettingsButton';
import { ThemedText } from '@/components/ThemedText';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function ProgressScreen() {
  const { colors, spacing, radius } = useTheme();
  const { resetProfile } = useProfile();

  return (
    <Screen title="Progress" subtitle="Track your trends over time." action={<SettingsButton />}>
      <Card>
        <ThemedText variant="label" color="textSubtle">
          This week
        </ThemedText>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 120 }}>
          {days.map((d, i) => (
            <View key={i} style={{ alignItems: 'center', gap: spacing.xs }}>
              <View style={{ width: 22, height: 12, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted }} />
              <ThemedText variant="caption" color="textSubtle">
                {d}
              </ThemedText>
            </View>
          ))}
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Card style={{ flex: 1 }}>
          <ThemedText variant="label" color="textSubtle">
            Weight
          </ThemedText>
          <ThemedText variant="heading">-- kg</ThemedText>
        </Card>
        <Card style={{ flex: 1 }}>
          <ThemedText variant="label" color="textSubtle">
            Streak
          </ThemedText>
          <ThemedText variant="heading">0 days</ThemedText>
        </Card>
      </View>

      {/* Development only: lets you run onboarding again without reinstalling. */}
      {__DEV__ ? (
        <Button
          title="Reset onboarding (dev)"
          variant="secondary"
          icon="refresh"
          onPress={resetProfile}
          style={{ marginTop: spacing.lg }}
        />
      ) : null}
    </Screen>
  );
}
