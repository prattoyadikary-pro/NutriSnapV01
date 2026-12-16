import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressBar } from '@/components/ProgressBar';
import { ThemedText } from '@/components/ThemedText';
import { Badge } from '@/components/motivation/Badge';
import { StreakFlame } from '@/components/progress/StreakFlame';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useI18n } from '@/lib/i18n';
import { ACHIEVEMENTS, bestStreak, isLogged, levelThreshold } from '@/lib/motivation';
import { useMotivation } from '@/lib/motivationData';
import { useTheme } from '@/lib/useTheme';

/** Level, streak (with rest days) and every badge. */
export default function AchievementsScreen() {
  const { t } = useI18n();
  const { colors, spacing } = useTheme();
  const { streak, level, xp, unlocked, days } = useMotivation();
  const best = Math.max(streak.days, bestStreak(days.filter(isLogged).map((d) => d.day)));

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
      <Card index={0} tone="tinted" style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="star" size={26} color={colors.accent} />
          <ThemedText variant="title">{t('motivation.level', { n: level.level })}</ThemedText>
        </View>
        <ProgressBar progress={level.progress} height={10} color={colors.accent} />
        <ThemedText variant="caption" color="textMuted">
          {t('motivation.levelProgress', { xp, next: levelThreshold(level.level + 1) })} · {t('motivation.xpToNext', { n: level.levelSize - level.intoLevel, level: level.level + 1 })}
        </ThemedText>
        <ThemedText variant="caption" color="textMuted">
          {t('motivation.howXp')}
        </ThemedText>
      </Card>

      <Card index={1} style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <StreakFlame streak={streak.days} size={28} />
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong">{streak.days > 0 ? t('motivation.streakDays', { n: streak.days }) : t('motivation.streakStart')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {t('motivation.bestStreak', { n: best })}
            </ThemedText>
          </View>
        </View>
        <ThemedText variant="caption" color="textMuted">
          {streak.restAvailable ? t('motivation.restAvailable') : t('motivation.restUsed')}. {t('motivation.restInfo')}
        </ThemedText>
      </Card>

      <AnimatedPressable accessibilityRole="button" onPress={() => router.push('/recap')}>
        <Card index={2} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="calendar" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong">{t('motivation.recap')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {t('motivation.recapHint')}
            </ThemedText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Card>
      </AnimatedPressable>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <ThemedText variant="heading">{t('motivation.badges')}</ThemedText>
        <ThemedText variant="caption" color="textMuted">
          {t('motivation.badgesCount', { n: ACHIEVEMENTS.filter((a) => unlocked.has(a.id)).length, total: ACHIEVEMENTS.length })}
        </ThemedText>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {ACHIEVEMENTS.map((a, i) => {
          const got = unlocked.has(a.id);
          return (
            <View
              key={a.id}
              accessible
              accessibilityLabel={`${t(`badge.${a.id}.title`)}. ${t(`badge.${a.id}.text`)}. ${got ? t('motivation.unlocked') : t('motivation.locked')}`}
              style={{ width: '31%', alignItems: 'center', gap: 6, paddingVertical: spacing.sm }}>
              <Badge achievement={a} unlocked={got} size={64} index={i} />
              <ThemedText variant="label" style={{ textAlign: 'center' }} color={got ? 'text' : 'textMuted'}>
                {t(`badge.${a.id}.title`)}
              </ThemedText>
              <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }} numberOfLines={2}>
                {t(`badge.${a.id}.text`)}
              </ThemedText>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
