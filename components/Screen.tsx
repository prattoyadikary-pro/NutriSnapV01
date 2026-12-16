import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

type Props = {
  title: string;
  subtitle?: string;
  /** Shown to the right of the title, e.g. a settings button. */
  action?: ReactNode;
  children?: ReactNode;
};

/** Standard screen shell: safe area, themed background, large title, scrolling content. */
export function Screen({ title, subtitle, action, children }: Props) {
  const { colors, spacing } = useTheme();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ padding: spacing.md + 4, paddingBottom: spacing.xxl, gap: spacing.md }}
        showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.xs }}>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <ThemedText variant="title">{title}</ThemedText>
            {subtitle ? <ThemedText color="textMuted">{subtitle}</ThemedText> : null}
          </View>
          {action}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
