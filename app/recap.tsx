import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { LinearGradient } from 'expo-linear-gradient';

import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedCard } from '@/components/ui/AnimatedCard';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { weekRecap } from '@/lib/motivation';
import { useMotivation } from '@/lib/motivationData';
import { parseDay } from '@/lib/progress';
import { useTheme } from '@/lib/useTheme';

/** This week's (or an earlier week's) recap, shareable as an image. */
export default function RecapScreen() {
  const { t, lang } = useI18n();
  const { colors, gradients, spacing, radius } = useTheme();
  const { days, targets } = useMotivation();
  const toast = useToast();
  const [weeksBack, setWeeksBack] = useState(0);
  const [sharing, setSharing] = useState(false);
  const shot = useRef<ComponentRef<typeof View>>(null);

  const recap = useMemo(() => {
    if (!targets) return null;
    const d = new Date();
    d.setDate(d.getDate() - weeksBack * 7);
    return weekRecap(days, d, targets);
  }, [days, targets, weeksBack]);
  if (!recap) return null;

  const fmt = (day: string) => parseDay(day).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short' });
  const stats: { key: string; value: number; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; suffix?: string }[] = [
    { key: 'days', value: recap.daysLogged, label: t('recap.daysLogged'), icon: 'calendar', color: colors.primary, suffix: ' / 7' },
    { key: 'meals', value: recap.meals, label: t('recap.meals'), icon: 'restaurant', color: colors.accent },
    { key: 'water', value: recap.glasses, label: t('recap.glasses'), icon: 'water', color: colors.water },
    { key: 'protein', value: recap.proteinDays, label: t('recap.proteinDays'), icon: 'barbell', color: colors.protein },
    { key: 'score', value: recap.avgScore ?? 0, label: t('recap.avgScore'), icon: 'ribbon', color: colors.fat },
    { key: 'xp', value: recap.xp, label: t('recap.xp'), icon: 'star', color: colors.accent },
  ];

  async function share() {
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      const uri = await captureRef(shot, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('recap.title') });
    } catch (e) {
      console.warn('Sharing recap failed', e);
      toast.show(t('recap.shareFailed'), 'info');
    } finally {
      setSharing(false);
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AnimatedPressable accessibilityRole="button" accessibilityLabel={t('recap.prev')} haptic="selection" onPress={() => setWeeksBack((w) => Math.min(w + 1, 12))} style={{ padding: spacing.sm }}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </AnimatedPressable>
        <ThemedText variant="bodyStrong">{t('recap.range', { from: fmt(recap.weekStart), to: fmt(recap.weekEnd) })}</ThemedText>
        <AnimatedPressable accessibilityRole="button" accessibilityLabel={t('recap.next')} haptic="selection" disabled={weeksBack === 0} onPress={() => setWeeksBack((w) => Math.max(0, w - 1))} style={{ padding: spacing.sm, opacity: weeksBack === 0 ? 0.3 : 1 }}>
          <Ionicons name="chevron-forward" size={22} color={colors.text} />
        </AnimatedPressable>
      </View>

      {/* Everything inside this view becomes the shared image. */}
      <View ref={shot} collapsable={false} style={{ borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.background }}>
        <LinearGradient colors={gradients.hero} style={{ padding: spacing.lg, gap: spacing.md }}>
          <View style={{ gap: spacing.xs }}>
            <ThemedText variant="label" color="primary">
              {t('recap.title')} · {t('recap.range', { from: fmt(recap.weekStart), to: fmt(recap.weekEnd) })}
            </ThemedText>
            <ThemedText variant="title">{t(`recap.h.${recap.highlight}`)}</ThemedText>
          </View>
          <View key={recap.weekStart} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {stats.map((s, i) => (
              <AnimatedCard key={s.key} index={i} entrance="pop" style={{ width: '48%', flexGrow: 1, gap: 4, padding: spacing.md }}>
                <Ionicons name={s.icon} size={20} color={s.color} />
                <AnimatedNumber value={s.value} fromZero suffix={s.suffix} variant="title" />
                <ThemedText variant="caption" color="textMuted">
                  {s.label}
                </ThemedText>
              </AnimatedCard>
            ))}
          </View>
          <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
            {t('recap.footer')}
          </ThemedText>
        </LinearGradient>
      </View>

      <Button title={t('recap.share')} icon="share-outline" loading={sharing} onPress={share} />
    </ScrollView>
  );
}
