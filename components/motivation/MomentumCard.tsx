import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressBar } from '@/components/ProgressBar';
import { ThemedText } from '@/components/ThemedText';
import { StreakFlame } from '@/components/progress/StreakFlame';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useI18n } from '@/lib/i18n';
import { SCORE_WEIGHTS, scoreTier, type ScorePart } from '@/lib/motivation';
import { useMotivation } from '@/lib/motivationData';
import { useTheme } from '@/lib/useTheme';

const PART_COLOR = { protein: 'protein', fibre: 'success', water: 'water', variety: 'fat' } as const;

/** Today: streak, level and the balance score. Everything here is about showing up and balance, never eating less. */
export function MomentumCard({ index = 0 }: { index?: number }) {
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { ready, streak, score, level } = useMotivation();
  if (!ready) return null;

  return (
    <Card index={index} style={{ gap: spacing.md }}>
      <AnimatedPressable accessibilityRole="button" accessibilityLabel={t('motivation.badges')} onPress={() => router.push('/achievements')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <StreakFlame streak={streak.days} size={30} />
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText variant="bodyStrong">{streak.days > 0 ? t('motivation.streakDays', { n: streak.days }) : t('motivation.streakStart')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {streak.days > 0 ? (streak.loggedToday ? t('motivation.streakToday') : t('motivation.streakKeepGoing')) : t('motivation.restInfo')}
            </ThemedText>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4, minWidth: 84 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Ionicons name="star" size={12} color={colors.accentText} />
              <ThemedText variant="label" style={{ color: colors.accentText }}>
                {t('motivation.level', { n: level.level })}
              </ThemedText>
            </View>
            <View style={{ width: 84 }}>
              <ProgressBar progress={level.progress} height={6} color={colors.accent} />
            </View>
          </View>
        </View>
      </AnimatedPressable>

      <View style={{ height: 1, backgroundColor: colors.border }} />

      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <ThemedText variant="subheading">{t('motivation.score')}</ThemedText>
          {score ? <AnimatedNumber value={score.score} suffix=" / 100" variant="heading" color="primary" /> : null}
        </View>
        {score ? (
          <>
            <ThemedText color="textMuted">{t(`motivation.tier.${scoreTier(score.score)}`)}</ThemedText>
            {(Object.keys(SCORE_WEIGHTS) as ScorePart[]).map((k) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <ThemedText variant="caption" style={{ width: 64 }}>
                  {t(`motivation.part.${k}`)}
                </ThemedText>
                <View style={{ flex: 1 }}>
                  <ProgressBar progress={score.parts[k].share} height={6} color={colors[PART_COLOR[k]]} />
                </View>
                <ThemedText variant="caption" color="textMuted" style={{ width: 40, textAlign: 'right' }}>
                  {t('motivation.points', { n: score.parts[k].points, max: score.parts[k].max })}
                </ThemedText>
              </View>
            ))}
            {score.tips[0] ? (
              <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' }}>
                <Ionicons name="bulb-outline" size={16} color={colors.primary} style={{ marginTop: 2 }} />
                <ThemedText variant="caption" color="textMuted" style={{ flex: 1 }}>
                  {t(`motivation.tip.${score.tips[0]}`)}
                </ThemedText>
              </View>
            ) : null}
          </>
        ) : (
          <ThemedText color="textMuted">{t('motivation.scoreNone')}</ThemedText>
        )}
        <ThemedText variant="caption" color="textSubtle">
          {t('motivation.scoreAbout')}
        </ThemedText>
      </View>
    </Card>
  );
}
