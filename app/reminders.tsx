import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, ScrollView, Switch, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { DayChips } from '@/components/reminders/DayChips';
import { TimeField } from '@/components/reminders/TimeField';
import { haptic } from '@/components/ui/AnimatedPressable';
import { useToast } from '@/components/ui/Toast';
import { useI18n, type StringKey } from '@/lib/i18n';
import { permissionState, requestPermission, sendTestReminder, type PermissionState } from '@/lib/notify';
import { WATER_INTERVALS, type ReminderSettings, type TimedReminder } from '@/lib/reminderPlan';
import { markIntroSeen, useReminderSettings } from '@/lib/reminderSettings';
import { useTheme } from '@/lib/useTheme';

export default function RemindersScreen() {
  const { t, lang } = useI18n();
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const { settings, save } = useReminderSettings();
  const [perm, setPerm] = useState<PermissionState | null>(null);

  const checkPermission = useCallback(() => {
    permissionState().then(setPerm).catch(() => setPerm('undetermined'));
  }, []);
  useEffect(() => {
    checkPermission();
    // Coming back from the phone's settings.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && checkPermission());
    return () => sub.remove();
  }, [checkPermission]);

  const update = (fn: (s: ReminderSettings) => ReminderSettings) => save(fn(settings));
  const setMeal = (k: keyof ReminderSettings['meals'], patch: Partial<TimedReminder>) =>
    update((s) => ({ ...s, meals: { ...s.meals, [k]: { ...s.meals[k], ...patch } } }));
  const setSnack = (i: number, patch: Partial<TimedReminder>) =>
    update((s) => ({ ...s, snacks: s.snacks.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  async function allow() {
    markIntroSeen();
    setPerm(await requestPermission(lang));
  }

  async function test() {
    if (perm !== 'granted') {
      const p = await requestPermission(lang);
      setPerm(p);
      if (p !== 'granted') return;
    }
    await sendTestReminder(lang);
    haptic('success');
    toast.show(t('reminders.testSent'), 'info');
  }

  const off = perm !== null && perm !== 'granted';

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
      <ThemedText color="textMuted">{t('reminders.subtitle')}</ThemedText>

      {off ? (
        <Card tone="tinted" style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            <Ionicons name="notifications-off-outline" size={22} color={colors.textMuted} />
            <ThemedText variant="bodyStrong" style={{ flex: 1 }}>
              {t('reminders.permissionOff')}
            </ThemedText>
          </View>
          {perm === 'denied' ? (
            <>
              <ThemedText color="textMuted">{t('reminders.permissionHint')}</ThemedText>
              <Button title={t('reminders.openSettings')} variant="secondary" icon="settings-outline" onPress={() => Linking.openSettings()} />
            </>
          ) : (
            <Button title={t('reminders.allow')} icon="notifications-outline" onPress={allow} />
          )}
        </Card>
      ) : null}

      <Section title={t('reminders.meals')} icon="restaurant-outline">
        {(['breakfast', 'lunch', 'dinner'] as const).map((k, i) => (
          <Row key={k} first={i === 0} label={t(`meal.${k}` as StringKey)} reminder={settings.meals[k]} onChange={(p) => setMeal(k, p)} />
        ))}
      </Section>

      <Section title={t('reminders.snacks')} icon="nutrition-outline">
        {settings.snacks.map((s, i) => (
          <Row key={i} first={i === 0} label={t('reminders.snack', { n: i + 1 })} reminder={s} onChange={(p) => setSnack(i, p)} />
        ))}
      </Section>

      <Section
        title={t('reminders.water')}
        icon="water-outline"
        toggle={{ value: settings.water.enabled, onChange: (v) => update((s) => ({ ...s, water: { ...s.water, enabled: v } })) }}>
        <View style={{ gap: spacing.sm, opacity: settings.water.enabled ? 1 : 0.5 }}>
          <ThemedText variant="caption" color="textMuted">
            {t('reminders.waterEvery')}
          </ThemedText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {WATER_INTERVALS.map((m) => (
              <Chip
                key={m}
                role="radio"
                disabled={!settings.water.enabled}
                selected={settings.water.everyMinutes === m}
                label={m < 60 || m % 60 ? t('reminders.minutes', { n: m }) : t('reminders.hours', { n: m / 60 })}
                onPress={() => update((s) => ({ ...s, water: { ...s.water, everyMinutes: m } }))}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <ThemedText style={{ flex: 1 }}>{t('reminders.waterFrom')}</ThemedText>
            <TimeField label={t('reminders.waterFrom')} disabled={!settings.water.enabled} value={settings.water.start} onChange={(v) => update((s) => ({ ...s, water: { ...s.water, start: v } }))} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <ThemedText style={{ flex: 1 }}>{t('reminders.waterTo')}</ThemedText>
            <TimeField label={t('reminders.waterTo')} disabled={!settings.water.enabled} value={settings.water.end} onChange={(v) => update((s) => ({ ...s, water: { ...s.water, end: v } }))} />
          </View>
          <DayChips days={settings.water.days} disabled={!settings.water.enabled} onChange={(d) => update((s) => ({ ...s, water: { ...s.water, days: d } }))} />
        </View>
      </Section>

      <Section
        title={t('reminders.sleep')}
        icon="moon-outline"
        toggle={{ value: settings.sleep.enabled, onChange: (v) => update((s) => ({ ...s, sleep: { ...s.sleep, enabled: v } })) }}>
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <ThemedText style={{ flex: 1 }}>{t('reminders.bedtime')}</ThemedText>
            <TimeField label={t('reminders.bedtime')} disabled={!settings.sleep.enabled} value={settings.sleep.bedtime} onChange={(v) => update((s) => ({ ...s, sleep: { ...s.sleep, bedtime: v } }))} />
          </View>
          <ThemedText variant="caption" color="textMuted">
            {t('reminders.windDownHint')}
          </ThemedText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <ThemedText style={{ flex: 1 }}>{t('reminders.wake')}</ThemedText>
            <TimeField label={t('reminders.wake')} disabled={!settings.sleep.enabled || !settings.sleep.wakeEnabled} value={settings.sleep.wake} onChange={(v) => update((s) => ({ ...s, sleep: { ...s.sleep, wake: v } }))} />
            <Switch
              accessibilityLabel={t('reminders.wake')}
              disabled={!settings.sleep.enabled}
              value={settings.sleep.wakeEnabled}
              onValueChange={(v) => update((s) => ({ ...s, sleep: { ...s.sleep, wakeEnabled: v } }))}
              trackColor={{ true: colors.primary }}
            />
          </View>
          <DayChips days={settings.sleep.days} disabled={!settings.sleep.enabled} onChange={(d) => update((s) => ({ ...s, sleep: { ...s.sleep, days: d } }))} />
        </View>
      </Section>

      <Section
        title={t('reminders.quiet')}
        icon="volume-mute-outline"
        toggle={{ value: settings.quiet.enabled, onChange: (v) => update((s) => ({ ...s, quiet: { ...s.quiet, enabled: v } })) }}>
        <View style={{ gap: spacing.sm, opacity: settings.quiet.enabled ? 1 : 0.5 }}>
          <ThemedText variant="caption" color="textMuted">
            {t('reminders.quietHint')}
          </ThemedText>
          <ToggleRow
            label={t('reminders.quietUseSleep')}
            value={settings.quiet.useSleepTimes}
            disabled={!settings.quiet.enabled}
            onChange={(v) => update((s) => ({ ...s, quiet: { ...s.quiet, useSleepTimes: v } }))}
          />
          {settings.quiet.useSleepTimes ? null : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <ThemedText style={{ flex: 1 }}>{t('reminders.quietFrom')}</ThemedText>
                <TimeField label={t('reminders.quietFrom')} disabled={!settings.quiet.enabled} value={settings.quiet.start} onChange={(v) => update((s) => ({ ...s, quiet: { ...s.quiet, start: v } }))} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <ThemedText style={{ flex: 1 }}>{t('reminders.quietTo')}</ThemedText>
                <TimeField label={t('reminders.quietTo')} disabled={!settings.quiet.enabled} value={settings.quiet.end} onChange={(v) => update((s) => ({ ...s, quiet: { ...s.quiet, end: v } }))} />
              </View>
            </>
          )}
        </View>
      </Section>

      <Section title={t('reminders.smart')} icon="sparkles-outline">
        <ToggleRow label={t('reminders.smartMeals')} value={settings.smart.skipLoggedMeals} onChange={(v) => update((s) => ({ ...s, smart: { ...s.smart, skipLoggedMeals: v } }))} />
        <ToggleRow label={t('reminders.smartWater')} value={settings.smart.skipWaterWhenGoalMet} onChange={(v) => update((s) => ({ ...s, smart: { ...s.smart, skipWaterWhenGoalMet: v } }))} />
      </Section>

      <Button title={t('reminders.test')} icon="notifications-outline" variant="secondary" onPress={test} />
      {Platform.OS === 'android' ? (
        <ThemedText variant="caption" color="textSubtle">
          {t('reminders.channelsHint')}
        </ThemedText>
      ) : null}
    </ScrollView>
  );
}

function Section({ title, icon, toggle, children }: { title: string; icon: keyof typeof Ionicons.glyphMap; toggle?: { value: boolean; onChange: (v: boolean) => void }; children: ReactNode }) {
  const { colors, spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Ionicons name={icon} size={20} color={colors.primary} />
        <ThemedText variant="subheading" style={{ flex: 1 }}>
          {title}
        </ThemedText>
        {toggle ? <Switch accessibilityLabel={title} value={toggle.value} onValueChange={toggle.onChange} trackColor={{ true: colors.primary }} /> : null}
      </View>
      {children}
    </Card>
  );
}

function Row({ label, reminder, onChange, first }: { label: string; reminder: TimedReminder; onChange: (p: Partial<TimedReminder>) => void; first?: boolean }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm, paddingTop: first ? 0 : spacing.sm, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <ThemedText variant="bodyStrong" style={{ flex: 1 }}>
          {label}
        </ThemedText>
        <TimeField label={label} value={reminder.time} disabled={!reminder.enabled} onChange={(time) => onChange({ time })} />
        <Switch accessibilityLabel={label} value={reminder.enabled} onValueChange={(enabled) => onChange({ enabled })} trackColor={{ true: colors.primary }} />
      </View>
      {reminder.enabled ? <DayChips days={reminder.days} onChange={(days) => onChange({ days })} /> : null}
    </View>
  );
}

function ToggleRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <ThemedText style={{ flex: 1 }}>{label}</ThemedText>
      <Switch accessibilityLabel={label} disabled={disabled} value={value} onValueChange={onChange} trackColor={{ true: colors.primary }} />
    </View>
  );
}
