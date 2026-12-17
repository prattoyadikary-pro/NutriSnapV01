import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Alert, ScrollView } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Durations, EASE_IN_OUT } from '@/constants/motion';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable, haptic } from '@/components/ui/AnimatedPressable';
import { useToast } from '@/components/ui/Toast';
import { useMemories } from '@/lib/coachMemory';
import { useI18n } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/** "What Peter knows about me": every remembered fact, each one deletable. */
export default function CoachMemoryScreen() {
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const toast = useToast();
  const { memories, loading, error, reload, remove, removeAll } = useMemories();

  async function forget(id: number) {
    try {
      await remove(id);
      haptic('light');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : t('memory.failed'), 'error');
    }
  }

  function forgetAll() {
    Alert.alert(t('memory.allTitle'), t('memory.allText'), [
      { text: t('coach.cancel'), style: 'cancel' },
      {
        text: t('memory.all'),
        style: 'destructive',
        onPress: async () => {
          try {
            await removeAll();
            toast.show(t('memory.allDone'), 'success');
          } catch (e) {
            toast.show(e instanceof Error ? e.message : t('memory.failed'), 'error');
          }
        },
      },
    ]);
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl }}>
      <ThemedText color="textMuted">{t('memory.intro')}</ThemedText>
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />
      ) : error ? (
        <Card style={{ gap: spacing.sm }}>
          <ThemedText color="textMuted">{error}</ThemedText>
          <Button title={t('coach.retry')} variant="secondary" icon="refresh" onPress={reload} />
        </Card>
      ) : memories.length === 0 ? (
        <Card tone="tinted" style={{ alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg }}>
          <Ionicons name="bookmark-outline" size={28} color={colors.primary} />
          <ThemedText variant="bodyStrong">{t('memory.emptyTitle')}</ThemedText>
          <ThemedText variant="caption" color="textMuted" style={{ textAlign: 'center' }}>
            {t('memory.empty')}
          </ThemedText>
        </Card>
      ) : (
        <>
          {memories.map((m, i) => (
            <Animated.View
              key={m.id}
              entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 8) * 40)}
              exiting={reduced ? undefined : FadeOut.duration(180)}
              layout={reduced ? undefined : LinearTransition.duration(Durations.normal).easing(EASE_IN_OUT)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm + 2, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Ionicons name="bookmark" size={16} color={colors.primary} />
              <ThemedText style={{ flex: 1 }}>{m.fact}</ThemedText>
              <AnimatedPressable accessibilityRole="button" accessibilityLabel={t('memory.delete', { fact: m.fact })} hitSlop={10} onPress={() => forget(m.id)} style={{ padding: 4 }}>
                <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
              </AnimatedPressable>
            </Animated.View>
          ))}
          <Button title={t('memory.all')} variant="ghost" icon="trash-outline" onPress={forgetAll} style={{ marginTop: spacing.sm }} />
        </>
      )}
      <ThemedText variant="caption" color="textSubtle" style={{ marginTop: spacing.sm }}>
        {t('memory.footer')}
      </ThemedText>
    </ScrollView>
  );
}
