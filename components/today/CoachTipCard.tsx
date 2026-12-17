import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Durations, EASE_IN_OUT } from '@/constants/motion';

import { CoachAvatar } from '@/components/coach/Avatar';
import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useDailyTip } from '@/lib/coachTip';
import { useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/**
 * The coach on Today: Peter's tip of the day when there is one (at most one a day), otherwise the
 * plain "Ask Peter" card. If the coach or Gemini is unavailable this quietly stays the plain card.
 */
export function CoachTipCard({ index = 2 }: { index?: number }) {
  const { t, lang } = useI18n();
  const { colors, spacing } = useTheme();
  const { reduced } = useMotion();
  const { tip, dismiss } = useDailyTip(lang);

  return (
    <Animated.View layout={reduced ? undefined : LinearTransition.duration(Durations.normal).easing(EASE_IN_OUT)}>
      <AnimatedPressable accessibilityRole="button" accessibilityLabel={tip ? `${t('tip.title')}: ${tip}. ${t('tip.ask')}` : t('coach.todayCard')} onPress={() => router.navigate('/coach')}>
        <Card index={index} tone="tinted" style={{ flexDirection: 'row', alignItems: tip ? 'flex-start' : 'center', gap: spacing.sm }}>
          <CoachAvatar mood="idle" size={40} />
          {tip ? (
            <Animated.View key="tip" entering={reduced ? undefined : FadeIn.duration(300)} exiting={reduced ? undefined : FadeOut.duration(150)} style={{ flex: 1, gap: 4 }}>
              <ThemedText variant="label" color="primary">
                {t('tip.title')}
              </ThemedText>
              <ThemedText>{tip}</ThemedText>
              <ThemedText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                {t('tip.ask')} →
              </ThemedText>
            </Animated.View>
          ) : (
            <View style={{ flex: 1 }}>
              <ThemedText variant="bodyStrong">{t('coach.todayCard')}</ThemedText>
              <ThemedText variant="caption" color="textMuted">
                {t('coach.todayHint')}
              </ThemedText>
            </View>
          )}
          {tip ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('tip.dismiss')} hitSlop={12} onPress={dismiss}>
              <Ionicons name="close" size={18} color={colors.textSubtle} />
            </Pressable>
          ) : (
            <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
          )}
        </Card>
      </AnimatedPressable>
    </Animated.View>
  );
}
