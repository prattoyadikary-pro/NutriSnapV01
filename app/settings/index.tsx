import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { AccountSection } from '@/components/AccountSection';
import { Card } from '@/components/Card';
import { TargetsSummary } from '@/components/TargetsSummary';
import { ThemedText } from '@/components/ThemedText';
import { findCountry, flagEmoji } from '@/constants/countries';
import { type EditableField, FIELD_LABELS } from '@/lib/profileFields';
import { type Profile, useProfile } from '@/lib/profile';
import { cmToFtIn, formatOneDecimal, kgToLb } from '@/lib/units';
import { Chip } from '@/components/Chip';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

const SEX = { male: 'Male', female: 'Female' } as const;
const ACTIVITY = {
  sedentary: 'Sedentary',
  light: 'Lightly active',
  moderate: 'Moderately active',
  very: 'Very active',
  extreme: 'Extremely active',
} as const;
const BODY = { slim: 'Slim', average: 'Average', muscular: 'Muscular', higher: 'Higher body fat' } as const;
const GOAL = { lose: 'Lose weight', maintain: 'Maintain', gain: 'Gain weight', bulk: 'Bulk up' } as const;
const PACE = { slow: 'slow', moderate: 'moderate', fast: 'fast' } as const;
const DIET = { nonveg: 'Non-vegetarian', vegetarian: 'Vegetarian', vegan: 'Vegan', halal: 'Halal' } as const;

function summarize(field: EditableField, p: Profile): string {
  switch (field) {
    case 'name':
      return p.name;
    case 'sex':
      return SEX[p.sex];
    case 'age':
      return `${p.age} years`;
    case 'height': {
      if (p.heightUnit === 'cm') return `${formatOneDecimal(p.heightCm)} cm`;
      const { ft, inch } = cmToFtIn(p.heightCm);
      return `${ft} ft ${inch} in`;
    }
    case 'weight':
      return p.weightUnit === 'kg' ? `${formatOneDecimal(p.weightKg)} kg` : `${formatOneDecimal(kgToLb(p.weightKg))} lbs`;
    case 'activity':
      return ACTIVITY[p.activity];
    case 'country': {
      const c = findCountry(p.countryCode);
      return c ? `${flagEmoji(c.code)} ${c.name}` : p.countryCode;
    }
    case 'body':
      return p.bodyFatPct !== undefined ? `${p.bodyFatPct}% body fat` : p.bodyType ? BODY[p.bodyType] : 'Not set';
    case 'goal':
      return p.pace ? `${GOAL[p.goal]} · ${PACE[p.pace]}` : GOAL[p.goal];
    case 'diet':
      return p.avoidFoods ? `${DIET[p.diet]} · avoids ${p.avoidFoods}` : DIET[p.diet];
  }
}

const FIELDS: EditableField[] = [
  'name',
  'sex',
  'age',
  'height',
  'weight',
  'activity',
  'country',
  'body',
  'goal',
  'diet',
];

export default function SettingsScreen() {
  const { colors, spacing } = useTheme();
  const { lang, setLang, t } = useI18n();
  const { profile, syncing, syncError, refreshProfile } = useProfile();

  // Show the latest saved copy from Supabase (e.g. changes made on another phone).
  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  if (!profile) return null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md + 4, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <ThemedText variant="heading">Your daily targets</ThemedText>
      <ThemedText color="textMuted" style={{ marginTop: -spacing.xs }}>
        These update automatically when you change your details below.
      </ThemedText>
      <TargetsSummary input={profile} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md }}>
        <ThemedText variant="heading" style={{ flex: 1 }}>
          Your details
        </ThemedText>
        {syncing ? <ActivityIndicator size="small" color={colors.textSubtle} accessibilityLabel="Updating" /> : null}
      </View>
      {syncError ? (
        <ThemedText variant="caption" color="warning" style={{ marginTop: -spacing.xs }}>
          {syncError}
        </ThemedText>
      ) : null}
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        {FIELDS.map((field, i) => (
          <Pressable
            key={field}
            accessibilityRole="button"
            accessibilityLabel={`${FIELD_LABELS[field]}: ${summarize(field, profile)}. Edit`}
            onPress={() => router.push({ pathname: '/settings/[field]', params: { field } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              paddingVertical: spacing.sm + 2,
              paddingHorizontal: spacing.md,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: colors.border,
              backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
            })}>
            <View style={{ flex: 1 }}>
              <ThemedText variant="caption" color="textMuted">
                {FIELD_LABELS[field]}
              </ThemedText>
              <ThemedText numberOfLines={1}>{summarize(field, profile)}</ThemedText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
          </Pressable>
        ))}
      </Card>

      <ThemedText variant="heading" style={{ marginTop: spacing.md }}>
        {t('settings.language')}
      </ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.language')} style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Chip role="radio" label="English" selected={lang === 'en'} onPress={() => setLang('en')} style={{ flex: 1, alignItems: 'center' }} />
        <Chip role="radio" label="বাংলা" selected={lang === 'bn'} onPress={() => setLang('bn')} style={{ flex: 1, alignItems: 'center' }} />
      </View>
      <ThemedText variant="caption" color="textMuted" style={{ marginTop: -spacing.xs }}>
        {t('settings.languageHint')}
      </ThemedText>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/reminders')}
        style={({ pressed }) => ({ marginTop: spacing.md, opacity: pressed ? 0.7 : 1 })}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="notifications-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong">{t('settings.reminders')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {t('settings.remindersHint')}
            </ThemedText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Card>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push('/coach-memory')} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="bookmark-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong">{t('settings.memory')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {t('settings.memoryHint')}
            </ThemedText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Card>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/privacy')} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <ThemedText variant="bodyStrong">{t('settings.privacy')}</ThemedText>
            <ThemedText variant="caption" color="textMuted">
              {t('settings.privacyHint')}
            </ThemedText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Card>
      </Pressable>

      <AccountSection />
    </ScrollView>
  );
}
