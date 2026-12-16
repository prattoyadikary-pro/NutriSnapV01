import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { AccessibilityInfo, Modal, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { Badge } from '@/components/motivation/Badge';
import { Confetti } from '@/components/motivation/Confetti';
import { haptic } from '@/components/ui/AnimatedPressable';
import { Springs } from '@/constants/motion';
import { useI18n } from '@/lib/i18n';
import { ACHIEVEMENTS, type AchievementId } from '@/lib/motivation';
import { useMotivation } from '@/lib/motivationData';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

const byId = (id: AchievementId) => ACHIEVEMENTS.find((a) => a.id === id)!;

/** Shows new badges and level-ups, one at a time (or together when several arrive at once). */
export function CelebrationHost() {
  const { celebrations, dismissCelebration } = useMotivation();
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const current = celebrations[0];
  // A different confetti pattern for each celebration.
  const burst = !current ? 0 : current.kind === 'level' ? 100 + current.level : ACHIEVEMENTS.findIndex((a) => a.id === current.id) + 1;
  const badges = celebrations.filter((c) => c.kind === 'badge');
  const grouped = badges.length > 2;

  useEffect(() => {
    if (!current) return;
    haptic('success');
    const msg = current.kind === 'level' ? t('motivation.levelUp', { n: current.level }) : grouped ? t('motivation.newBadges', { n: badges.length }) : t(`badge.${current.id}.title` as never);
    AccessibilityInfo.announceForAccessibility(`${t('motivation.newBadge')} ${msg}`);
    // Only when the shown celebration changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, grouped]);

  if (!current) return null;
  const pop = reduced ? undefined : ZoomIn.springify().damping(Springs.bouncy.damping).stiffness(Springs.bouncy.stiffness);

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => dismissCelebration(grouped)}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0008', alignItems: 'center', justifyContent: 'center', padding: spacing.lg }]}>
        <Animated.View
          entering={pop}
          style={{ width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, alignItems: 'center', gap: spacing.md }}>
          {current.kind === 'level' ? (
            <>
              <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="star" size={52} color={colors.accent} />
              </View>
              <ThemedText variant="title" style={{ textAlign: 'center' }}>
                {t('motivation.levelUp', { n: current.level })}
              </ThemedText>
              <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
                {t('motivation.howXp')}
              </ThemedText>
            </>
          ) : grouped ? (
            <>
              <ThemedText variant="title" style={{ textAlign: 'center' }}>
                {t('motivation.newBadges', { n: badges.length })}
              </ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm }}>
                {badges.map((c, i) => (c.kind === 'badge' ? <Badge key={c.id} achievement={byId(c.id)} unlocked size={56} index={i} /> : null))}
              </View>
            </>
          ) : (
            <>
              <ThemedText variant="label" color="primary">
                {t('motivation.newBadge')}
              </ThemedText>
              <Badge achievement={byId(current.id)} unlocked size={104} />
              <Animated.View entering={reduced ? undefined : FadeIn.delay(200)} style={{ alignItems: 'center', gap: spacing.xs }}>
                <ThemedText variant="title" style={{ textAlign: 'center' }}>
                  {t(`badge.${current.id}.title` as never)}
                </ThemedText>
                <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
                  {t(`badge.${current.id}.text` as never)}
                </ThemedText>
              </Animated.View>
            </>
          )}
          <Button title={t('motivation.nice')} onPress={() => dismissCelebration(grouped && current.kind === 'badge')} style={{ alignSelf: 'stretch' }} />
        </Animated.View>
        {reduced ? null : <Confetti run={burst} />}
      </View>
    </Modal>
  );
}
