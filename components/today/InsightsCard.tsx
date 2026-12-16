import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import type { Insight } from '@/lib/insights';
import { useTheme } from '@/lib/useTheme';

const ICONS: Record<Insight['kind'], keyof typeof Ionicons.glyphMap> = {
  positive: 'sparkles',
  tip: 'bulb-outline',
  note: 'information-circle-outline',
};

export function InsightsCard({ insights, title, index = 0 }: { insights: Insight[]; title: string; index?: number }) {
  const { colors, spacing } = useTheme();
  if (insights.length === 0) return null;
  const color = (kind: Insight['kind']) => (kind === 'positive' ? colors.success : kind === 'tip' ? colors.carbs : colors.textMuted);
  return (
    <Card index={index} style={{ gap: spacing.sm }}>
      <ThemedText variant="subheading">{title}</ThemedText>
      {insights.map((i) => (
        <View key={i.id} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
          <Ionicons name={ICONS[i.kind]} size={20} color={color(i.kind)} style={{ marginTop: 2 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText variant="bodyStrong">{i.title}</ThemedText>
            <ThemedText color="textMuted">{i.message}</ThemedText>
          </View>
        </View>
      ))}
    </Card>
  );
}
