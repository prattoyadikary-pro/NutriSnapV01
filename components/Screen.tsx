import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useState, type ReactNode } from 'react';
import { Platform, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/ThemedText';
import { AnimatedBackdrop } from '@/components/ui/AnimatedBackdrop';
import { RefreshIndicator } from '@/components/ui/RefreshIndicator';
import { TAB_BAR_SPACE } from '@/components/ui/AnimatedTabBar';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type Props = {
  title: string;
  subtitle?: string;
  /** Shown to the right of the title, e.g. a settings button. */
  action?: ReactNode;
  children?: ReactNode;
  /** Pull down to refresh. The promise should resolve when the reload is done. */
  onRefresh?: () => Promise<unknown>;
};

/** Standard tab screen: soft gradient header, large title, scrolling content, room for the floating tab bar. */
export function Screen({ title, subtitle, action, children, onRefresh }: Props) {
  const { colors, gradients, spacing } = useTheme();
  const { enter } = useMotion();
  const [refreshing, setRefreshing] = useState(false);
  const pull = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler((e) => {
    pull.value = Math.max(0, -e.contentOffset.y);
  });

  const handleRefresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <LinearGradient colors={gradients.hero} style={[StyleSheet.absoluteFill, { height: 280 }]} pointerEvents="none" />
      <AnimatedBackdrop />
      {onRefresh ? <RefreshIndicator pull={pull} refreshing={refreshing} /> : null}
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              // iOS: hide the system spinner, our leaf indicator shows instead.
              // Android: no overscroll, so the themed native spinner stays visible.
              tintColor={Platform.OS === 'ios' ? 'transparent' : colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          ) : undefined
        }
        contentContainerStyle={{ padding: spacing.md + 4, paddingBottom: TAB_BAR_SPACE + spacing.lg, gap: spacing.md }}
        showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={enter(0)}
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.xs }}>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <ThemedText variant="title" accessibilityRole="header">
              {title}
            </ThemedText>
            {subtitle ? <ThemedText color="textMuted">{subtitle}</ThemedText> : null}
          </View>
          {action}
        </Animated.View>
        {children}
      </Animated.ScrollView>
    </SafeAreaView>
  );
}
