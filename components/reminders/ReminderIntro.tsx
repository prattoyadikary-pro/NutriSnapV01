import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Durations, EASE_OUT } from '@/constants/motion';

import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { useI18n } from '@/lib/i18n';
import { permissionState, requestPermission } from '@/lib/notify';
import { introSeen, markIntroSeen } from '@/lib/reminderSettings';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/**
 * Explains reminders once, after onboarding (not on first launch), before the system prompt.
 * Never shown again after either answer; Reminders in Settings can turn them on later.
 */
export function ReminderIntro() {
  const { t, lang } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Give the Today screen a moment to appear first.
    const timer = setTimeout(async () => {
      if ((await introSeen()) || (await permissionState()) !== 'undetermined') return;
      if (!cancelled) setShow(true);
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  function close() {
    markIntroSeen();
    setShow(false);
  }

  async function yes() {
    close();
    await requestPermission(lang).catch(() => undefined);
  }

  if (!show) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0007', justifyContent: 'flex-end' }]}>
        <Animated.View
          entering={reduced ? undefined : FadeInDown.duration(Durations.normal).easing(EASE_OUT)}
          style={{ backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
            <Ionicons name="notifications" size={32} color={colors.primary} />
          </View>
          <ThemedText variant="title" style={{ textAlign: 'center' }}>
            {t('reminders.introTitle')}
          </ThemedText>
          <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
            {t('reminders.introText')}
          </ThemedText>
          <Button title={t('reminders.introYes')} icon="notifications-outline" onPress={yes} />
          <Button title={t('reminders.introNo')} variant="ghost" onPress={close} />
        </Animated.View>
      </View>
    </Modal>
  );
}
