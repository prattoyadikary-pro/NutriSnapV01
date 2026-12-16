import { ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { PRIVACY_POLICY } from '@/constants/privacyPolicy';
import { formatReply } from '@/lib/coachFormat';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

/** The privacy policy (English; constants/privacyPolicy.ts). Open signed in or not. */
export default function PrivacyScreen() {
  const { t, lang } = useI18n();
  const { colors, spacing } = useTheme();
  const blocks = PRIVACY_POLICY.trim().split(/\n{2,}/);

  const rich = (text: string) =>
    formatReply(text).map((s, i) => (
      <ThemedText key={i} variant={s.bold ? 'bodyStrong' : 'body'}>
        {s.text}
      </ThemedText>
    ));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl * 2 }}>
      {lang === 'bn' ? (
        <ThemedText variant="caption" color="textMuted">
          {t('privacy.englishOnly')}
        </ThemedText>
      ) : null}
      {blocks.map((block, i) => {
        if (block.startsWith('# ')) {
          return (
            <ThemedText key={i} variant="title" accessibilityRole="header">
              {block.slice(2)}
            </ThemedText>
          );
        }
        if (block.startsWith('## ')) {
          return (
            <ThemedText key={i} variant="heading" accessibilityRole="header" style={{ marginTop: spacing.sm }}>
              {block.slice(3)}
            </ThemedText>
          );
        }
        const lines = block.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <View key={i} style={{ gap: 6 }}>
              {lines.map((l, j) => (
                <View key={j} style={{ flexDirection: 'row', gap: spacing.xs }}>
                  <ThemedText color="textMuted">•</ThemedText>
                  <ThemedText style={{ flex: 1 }}>{rich(l.slice(2))}</ThemedText>
                </View>
              ))}
            </View>
          );
        }
        return <ThemedText key={i}>{rich(block)}</ThemedText>;
      })}
    </ScrollView>
  );
}
