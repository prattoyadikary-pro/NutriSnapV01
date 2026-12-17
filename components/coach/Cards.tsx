import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInRight, useAnimatedProps, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { Durations, EASE_OUT, Springs } from '@/constants/motion';
import { fetchNearby } from '@/lib/coach';
import type { Card, CardItem, Place } from '@/lib/coachFormat';
import { useI18n, type StringKey } from '@/lib/i18n';
import { mealTypeForTime, type MealType } from '@/lib/meals';
import { useMotion } from '@/lib/useMotion';
import type { ThemeColors } from '@/constants/theme';
import { useTheme } from '@/lib/useTheme';
import { mapsDirectionsUrl, mapsSearchUrl } from '@/supabase/functions/coach-chat/cards';

type IconName = keyof typeof Ionicons.glyphMap;
const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export type CardHandlers = {
  /** Carry out a confirmed card. Resolves to an error message, or null when it worked. */
  onPerform: (card: Card, mealType?: MealType) => Promise<string | null>;
  onCancel: (card: Card) => void;
  onOpenScreen: (screen: Extract<Card, { kind: 'nav' }>['payload']['screen']) => void;
  /** Open "What Peter knows about me". */
  onOpenMemory: () => void;
  /** The card's status changed locally (e.g. places found). */
  onUpdate: (card: Card) => void;
};

/** fresh: the card arrived in this session's reply (not loaded from history). */
type Props = CardHandlers & { card: Card; messageId: number | null; index?: number; fresh?: boolean };

export function CoachCard(props: Props) {
  const { card } = props;
  switch (card.kind) {
    case 'confirm':
      return <ConfirmCard {...props} card={card} />;
    case 'meal':
    case 'scan':
      return <MealCard {...props} card={card} />;
    case 'today':
      return <TodayCard card={card} index={props.index} />;
    case 'week':
      return <WeekCard card={card} index={props.index} />;
    case 'nearby':
      return <NearbyCard {...props} card={card} />;
    case 'directions':
      return <DirectionsCard card={card} index={props.index} />;
    case 'nav':
      return <NavCard card={card} onOpen={props.onOpenScreen} index={props.index} />;
    case 'memory':
      return <MemoryCard {...props} card={card} />;
  }
}

// ---------------------------------------------------------------------------

function Shell({ icon, title, children, index = 0, tint }: { icon: IconName; title: string; children?: ReactNode; index?: number; tint?: keyof ThemeColors }) {
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const color = colors[tint ?? 'primary'];
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInDown.delay(index * 80).duration(Durations.normal).easing(EASE_OUT)}
      style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.sm + 4, gap: spacing.sm, width: '100%' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
          <Ionicons name={icon} size={16} color={color} />
        </View>
        <ThemedText variant="bodyStrong" style={{ flex: 1 }}>
          {title}
        </ThemedText>
      </View>
      {children}
    </Animated.View>
  );
}

/** Small result pill: "Logged 2 glasses of water". */
export function StatusPill({ ok, text }: { ok: boolean; text: string }) {
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(250)}
      accessible
      accessibilityLabel={text}
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: ok ? colors.primarySoft : colors.surfaceMuted }}>
      <Ionicons name={ok ? 'checkmark-circle' : 'information-circle-outline'} size={15} color={ok ? colors.primary : colors.textMuted} />
      <ThemedText variant="caption" style={{ color: ok ? colors.primary : colors.textMuted }}>
        {text}
      </ThemedText>
    </Animated.View>
  );
}

function useDoneLabel() {
  const { t } = useI18n();
  return (card: Card): string => {
    if (card.kind === 'confirm') {
      switch (card.action) {
        case 'log_water':
          return t(card.payload.glasses === 1 ? 'coach.done.water1' : 'coach.done.water', { n: card.payload.glasses });
        case 'log_weight':
          return t('coach.done.weight', { kg: card.payload.weight_kg });
        case 'log_meal':
          return t('coach.done.meal', { meal: t(`meal.${card.payload.meal_type}` as StringKey) });
        case 'set_reminder':
          return t('coach.done.reminder');
        case 'create_meal_plan':
          return t('coach.done.plan');
      }
    }
    return t('coach.done.logged');
  };
}

/** Confirm / Cancel row, or the outcome once decided. */
function Decision({ card, onConfirm, onCancel, confirmLabel }: { card: Card; onConfirm: () => Promise<void>; onCancel: () => void; confirmLabel: string }) {
  const { t } = useI18n();
  const { spacing } = useTheme();
  const doneLabel = useDoneLabel();
  const [busy, setBusy] = useState(false);
  if (card.status === 'confirmed') return <StatusPill ok text={doneLabel(card)} />;
  if (card.status === 'cancelled') return <StatusPill ok={false} text={t('coach.cancelled')} />;
  return (
    <View style={{ gap: spacing.xs }}>
      {card.status === 'failed' ? (
        <ThemedText variant="caption" color="textMuted">
          {card.result ? `${t('coach.failed')} ${card.result}` : t('coach.failed')}
        </ThemedText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Button
          title={card.status === 'failed' ? t('coach.retry') : confirmLabel}
          icon="checkmark"
          loading={busy}
          style={{ flex: 1 }}
          onPress={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
          }}
        />
        {card.status === 'pending' ? <Button title={t('coach.cancel')} variant="ghost" disabled={busy} onPress={onCancel} /> : null}
      </View>
    </View>
  );
}

function ItemsList({ items }: { items: CardItem[] }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      {items.map((i, n) => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ThemedText variant="caption" style={{ flex: 1 }} numberOfLines={1}>
            {i.name}
            {i.local_name ? <ThemedText variant="caption" color="textSubtle">{` · ${i.local_name}`}</ThemedText> : null}
          </ThemedText>
          {i.source === 'database' ? <Ionicons name="checkmark-done" size={13} color={colors.primary} accessibilityLabel={t('coach.checkedDb')} /> : null}
          <ThemedText variant="caption" color="textMuted">
            {`${Math.round(i.grams)} g · ${Math.round(i.calories)} kcal`}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

function Macros({ totals }: { totals: { calories: number; protein_g: number; carbs_g: number; fat_g: number } }) {
  const { colors, radius } = useTheme();
  const { t } = useI18n();
  const pill = (label: string, color: string) => (
    <View key={label} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted }}>
      <ThemedText variant="caption" style={{ color }}>
        {label}
      </ThemedText>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {pill(`${Math.round(totals.calories)} kcal`, colors.text)}
      {pill(`${t('nutrient.protein')} ${Math.round(totals.protein_g)} g`, colors.protein)}
      {pill(`${t('nutrient.carbs')} ${Math.round(totals.carbs_g)} g`, colors.carbs)}
      {pill(`${t('nutrient.fat')} ${Math.round(totals.fat_g)} g`, colors.fat)}
    </View>
  );
}

function ConfirmCard({ card, onPerform, onCancel, index }: Props & { card: Extract<Card, { kind: 'confirm' }> }) {
  const { t } = useI18n();
  let icon: IconName = 'checkmark-circle-outline';
  let title = '';
  let body: ReactNode = null;
  switch (card.action) {
    case 'log_water':
      icon = 'water';
      title = t(card.payload.glasses === 1 ? 'coach.ask.water1' : 'coach.ask.water', { n: card.payload.glasses });
      break;
    case 'log_weight':
      icon = 'scale-outline';
      title = t('coach.ask.weight', { kg: card.payload.weight_kg });
      break;
    case 'log_meal':
      icon = 'restaurant';
      title = t('coach.ask.meal', { meal: t(`meal.${card.payload.meal_type}` as StringKey) });
      body = (
        <>
          <ItemsList items={card.payload.items} />
          <Macros totals={card.payload.totals} />
        </>
      );
      break;
    case 'set_reminder': {
      const c = card.payload;
      icon = c.enabled ? 'notifications' : 'notifications-off-outline';
      const name = t(`coach.rem.${c.target}` as StringKey);
      title = c.enabled
        ? c.time !== undefined
          ? t('coach.ask.reminderAt', { name, time: hhmm(c.time) })
          : t('coach.ask.reminderOn', { name })
        : t('coach.ask.reminderOff', { name });
      if (c.target === 'water' && c.enabled && (c.every_minutes || c.start !== undefined)) {
        body = (
          <ThemedText variant="caption" color="textMuted">
            {[c.every_minutes ? t('coach.ask.every', { n: c.every_minutes }) : null, c.start !== undefined && c.end !== undefined ? `${hhmm(c.start)}–${hhmm(c.end)}` : null].filter(Boolean).join(' · ')}
          </ThemedText>
        );
      }
      break;
    }
    case 'create_meal_plan':
      icon = 'calendar';
      title = t(card.payload.days === 1 ? 'coach.ask.plan1' : 'coach.ask.plan', { n: card.payload.days });
      body = (
        <ThemedText variant="caption" color="textMuted">
          {t('coach.ask.planHint', { budget: t(card.payload.budget === 'low' ? 'plan.budgetLow' : card.payload.budget === 'high' ? 'plan.budgetHigh' : 'plan.budgetMedium') })}
        </ThemedText>
      );
      break;
  }
  return (
    <Shell icon={icon} title={title} index={index}>
      {body}
      <Decision card={card} confirmLabel={t('coach.confirm')} onConfirm={async () => void (await onPerform(card))} onCancel={() => onCancel(card)} />
    </Shell>
  );
}

function MealCard({ card, onPerform, onCancel, index }: Props & { card: Extract<Card, { kind: 'meal' | 'scan' }> }) {
  const { t } = useI18n();
  const { colors, spacing } = useTheme();
  const doneLabel = useDoneLabel();
  const [type, setType] = useState<MealType>(card.kind === 'meal' ? card.payload.meal_type : mealTypeForTime(new Date()));
  const [busy, setBusy] = useState(false);
  const p = card.payload;
  const fit = card.kind === 'meal' && card.payload.remaining_after !== null ? card.payload : null;

  return (
    <Shell icon={card.kind === 'scan' ? 'camera' : 'sparkles'} title={card.kind === 'meal' ? card.payload.name : t('coach.photoMeal')} index={index} tint="accentText">
      {card.kind === 'meal' && card.payload.craving ? (
        <ThemedText variant="caption" color="textMuted">
          {t('coach.craving', { food: card.payload.craving })}
        </ThemedText>
      ) : null}
      <ItemsList items={p.items} />
      <Macros totals={p.totals} />
      {fit ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={fit.remaining_after! >= 0 ? 'leaf-outline' : 'sunny-outline'} size={14} color={fit.remaining_after! >= 0 ? colors.primary : colors.warning} />
          <ThemedText variant="caption" style={{ flex: 1, color: fit.remaining_after! >= 0 ? colors.primary : colors.textMuted }}>
            {fit.remaining_after! >= 0
              ? t('coach.fits', { before: Math.round(fit.remaining_before!), after: Math.round(fit.remaining_after!) })
              : t('coach.fitsOver', { n: Math.round(-fit.remaining_after!) })}
          </ThemedText>
        </View>
      ) : null}
      {card.status === 'confirmed' ? (
        <StatusPill ok text={doneLabel(card)} />
      ) : card.status === 'cancelled' ? (
        <StatusPill ok={false} text={t('coach.cancelled')} />
      ) : (
        <View style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup">
            {MEAL_TYPES.map((m) => (
              <Chip key={m} role="radio" label={t(`meal.${m}` as StringKey)} selected={type === m} onPress={() => setType(m)} />
            ))}
          </View>
          {card.status === 'failed' ? (
            <ThemedText variant="caption" color="textMuted">
              {t('coach.failed')}
            </ThemedText>
          ) : null}
          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            <Button
              title={t('coach.logIt')}
              icon="add"
              loading={busy}
              style={{ flex: 1 }}
              onPress={async () => {
                setBusy(true);
                await onPerform(card, type);
                setBusy(false);
              }}
            />
            {card.kind === 'scan' && card.status === 'pending' ? <Button title={t('coach.notNow')} variant="ghost" disabled={busy} onPress={() => onCancel(card)} /> : null}
          </View>
        </View>
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function MiniRing({ value, target, label, unit, color, delay }: { value: number; target: number | null; label: string; unit: string; color: string; delay: number }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const size = 62;
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const share = target && target > 0 ? Math.min(value / target, 1) : 0;
  const progress = useSharedValue(reduced ? share : 0);
  useEffect(() => {
    progress.value = reduced ? share : withDelay(delay, withSpring(share, Springs.gentle));
  }, [share, delay, reduced, progress]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - progress.value) }));
  return (
    <View style={{ alignItems: 'center', gap: 4, flex: 1 }} accessible accessibilityLabel={`${label}: ${Math.round(value)}${target ? ` / ${Math.round(target)}` : ''} ${unit}`}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.surfaceMuted} strokeWidth={stroke} fill="none" />
          <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`} animatedProps={props} />
        </Svg>
        <ThemedText variant="caption" style={{ fontWeight: '700' }}>
          {Math.round(value)}
        </ThemedText>
      </View>
      <ThemedText variant="caption" color="textMuted" numberOfLines={1}>
        {label}
      </ThemedText>
      {target ? (
        <ThemedText variant="caption" color="textSubtle" style={{ fontSize: 11 }}>
          {`/ ${Math.round(target)} ${unit}`}
        </ThemedText>
      ) : null}
    </View>
  );
}

function TodayCard({ card, index }: { card: Extract<Card, { kind: 'today' }>; index?: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { totals, targets, glasses, water_goal } = card.payload;
  return (
    <Shell icon="today-outline" title={t('coach.todayTitle')} index={index}>
      <View style={{ flexDirection: 'row' }}>
        <MiniRing value={totals.calories} target={targets?.calories ?? null} label={t('coach.kcal')} unit="kcal" color={totals.calories > (targets?.calories ?? Infinity) ? colors.warning : colors.primary} delay={0} />
        <MiniRing value={totals.protein_g} target={targets?.protein_g ?? null} label={t('nutrient.protein')} unit="g" color={colors.protein} delay={90} />
        <MiniRing value={totals.fibre_g} target={targets?.fibre_g ?? null} label={t('nutrient.fibre')} unit="g" color={colors.fibre} delay={180} />
        <MiniRing value={glasses} target={water_goal} label={t('coach.water')} unit={t('coach.glasses')} color={colors.water} delay={270} />
      </View>
    </Shell>
  );
}

function WeekCard({ card, index }: { card: Extract<Card, { kind: 'week' }>; index?: number }) {
  const { t, lang } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const { days, averages, targets, days_logged } = card.payload;
  const max = Math.max(targets?.calories ?? 0, ...days.map((d) => d.calories), 1);
  const height = 70;
  return (
    <Shell icon="calendar-outline" title={t('coach.weekTitle')} index={index}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: height + 18 }}>
        {days.map((d, i) => {
          const h = Math.max(3, (d.calories / max) * height);
          const over = targets && d.calories > targets.calories;
          const weekday = new Date(`${d.day}T12:00:00`).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'narrow' });
          return (
            <View key={d.day} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`${d.day}: ${d.calories} kcal`}>
              <Animated.View
                entering={reduced ? undefined : FadeInDown.delay(i * 60).duration(Durations.normal).easing(EASE_OUT)}
                style={{ width: '70%', height: h, borderRadius: radius.sm, backgroundColor: d.meals === 0 ? colors.surfaceMuted : over ? colors.warning : colors.primary, opacity: d.meals === 0 ? 1 : 0.85 }}
              />
              <ThemedText variant="caption" color="textSubtle" style={{ fontSize: 11 }}>
                {weekday}
              </ThemedText>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <ThemedText variant="caption" color="textMuted">
          {t('coach.weekAvg', { kcal: averages.calories, protein: averages.protein_g })}
        </ThemedText>
        <ThemedText variant="caption" color="textMuted">
          {t(days_logged === 1 ? 'coach.weekLogged1' : 'coach.weekLogged', { n: days_logged })}
        </ThemedText>
      </View>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Places and maps
// ---------------------------------------------------------------------------

const openUrl = (url: string) => Linking.openURL(url).catch(() => undefined);

function formatDistance(m: number | null, lang: string): string | null {
  if (m === null) return null;
  const n = m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
  return lang === 'bn' ? n.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) : n;
}

type NearbyState = { kind: 'idle' } | { kind: 'check' } | { kind: 'explain' } | { kind: 'locating' } | { kind: 'denied' } | { kind: 'error' } | { kind: 'loaded'; places: Place[] };

function NearbyCard({ card, messageId, onUpdate, index, fresh }: Props & { card: Extract<Card, { kind: 'nearby' }> }) {
  const { t, lang } = useI18n();
  const { spacing } = useTheme();
  // Places can be listed (key set on the server) and this search hasn't run yet.
  const live = card.status === 'pending' && card.payload.places;
  const [state, setState] = useState<NearbyState>(live ? (fresh ? { kind: 'check' } : { kind: 'explain' }) : { kind: 'idle' });

  async function search() {
    setState({ kind: 'locating' });
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setState({ kind: 'denied' });
        return;
      }
      const pos = (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      // Rounded to about 100 m, used for this one search, never stored.
      const lat = Math.round(pos.coords.latitude * 1000) / 1000;
      const lng = Math.round(pos.coords.longitude * 1000) / 1000;
      const res = await fetchNearby(messageId!, card.id, lat, lng);
      setState({ kind: 'loaded', places: res.results });
      onUpdate({ ...card, status: 'done', result: res.configured ? `Found ${res.results.length}` : undefined });
    } catch {
      setState({ kind: 'error' });
    }
  }

  // Only the first time: explain why before the system asks. Afterwards search straight away.
  // Waits for the message id (it arrives when the reply finishes streaming).
  useEffect(() => {
    if (state.kind !== 'check' || messageId === null) return;
    Location.getForegroundPermissionsAsync()
      .then((p) => (p.granted ? search() : setState({ kind: 'explain' })))
      .catch(() => setState({ kind: 'explain' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageId]);

  const mapsButton = <Button title={t('coach.openMaps')} icon="map-outline" variant="secondary" onPress={() => openUrl(mapsSearchUrl(card.payload.query))} />;

  return (
    <Shell icon="location-outline" title={t('coach.nearbyTitle', { food: card.payload.query })} index={index}>
      {state.kind === 'explain' ? (
        <>
          <ThemedText variant="caption" color="textMuted">
            {t('coach.locationWhy')}
          </ThemedText>
          <Button title={t('coach.shareLocation')} icon="navigate" onPress={search} />
        </>
      ) : state.kind === 'check' || state.kind === 'locating' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <ActivityIndicator size="small" />
          <ThemedText variant="caption" color="textMuted">
            {t('coach.searching')}
          </ThemedText>
        </View>
      ) : state.kind === 'denied' ? (
        <ThemedText variant="caption" color="textMuted">
          {t('coach.locationOff')}
        </ThemedText>
      ) : state.kind === 'loaded' ? (
        state.places.length ? (
          <>
            <StatusPill ok text={t(state.places.length === 1 ? 'coach.found1' : 'coach.found', { n: state.places.length, food: card.payload.query })} />
            {state.places.map((p, i) => (
              <PlaceRow key={p.id || i} place={p} index={i} distance={formatDistance(p.distance_m, lang)} />
            ))}
            {/* Required attribution for Places results shown outside a Google map (not translated). */}
            <ThemedText variant="caption" color="textSubtle" style={{ alignSelf: 'flex-end', fontSize: 11 }} accessibilityLabel="Results from Google Maps">
              Google Maps
            </ThemedText>
          </>
        ) : (
          <ThemedText variant="caption" color="textMuted">
            {t('coach.noneFound')}
          </ThemedText>
        )
      ) : state.kind === 'error' ? (
        <ThemedText variant="caption" color="textMuted">
          {t('coach.nearbyFailed')}
        </ThemedText>
      ) : card.status === 'done' && card.result ? (
        <StatusPill ok text={card.result.startsWith('Found') ? t('coach.searched', { food: card.payload.query }) : t('coach.mapsOffered')} />
      ) : null}
      {mapsButton}
    </Shell>
  );
}

function PlaceRow({ place, index, distance }: { place: Place; index: number; distance: string | null }) {
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const meta = [distance, place.rating !== null ? `★ ${place.rating.toFixed(1)}${place.ratings ? ` (${place.ratings})` : ''}` : null].filter(Boolean).join(' · ');
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInRight.delay(index * 90).duration(Durations.normal).easing(EASE_OUT)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surfaceMuted }}>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText variant="bodyStrong" numberOfLines={1}>
          {place.name}
        </ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {meta ? (
            <ThemedText variant="caption" color="textMuted">
              {meta}
            </ThemedText>
          ) : null}
          {place.open_now !== null ? (
            <ThemedText variant="caption" style={{ color: place.open_now ? colors.primary : colors.textSubtle, fontWeight: '600' }}>
              {place.open_now ? t('coach.openNow') : t('coach.closed')}
            </ThemedText>
          ) : null}
        </View>
      </View>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`${t('coach.directions')}: ${place.name}`}
        onPress={() => openUrl(mapsDirectionsUrl({ name: place.name, place_id: place.id || null, address: place.address }))}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.primary }}>
        <Ionicons name="navigate" size={14} color={colors.onPrimary} />
        <ThemedText variant="caption" style={{ color: colors.onPrimary, fontWeight: '700' }}>
          {t('coach.directions')}
        </ThemedText>
      </AnimatedPressable>
    </Animated.View>
  );
}

function DirectionsCard({ card, index }: { card: Extract<Card, { kind: 'directions' }>; index?: number }) {
  const { t } = useI18n();
  return (
    <Shell icon="navigate-outline" title={card.payload.name} index={index}>
      {card.payload.address ? (
        <ThemedText variant="caption" color="textMuted">
          {card.payload.address}
        </ThemedText>
      ) : null}
      <Button title={t('coach.directions')} icon="navigate" onPress={() => openUrl(mapsDirectionsUrl(card.payload))} />
    </Shell>
  );
}

const SCREEN_ICONS: Record<Extract<Card, { kind: 'nav' }>['payload']['screen'], IconName> = {
  scan: 'scan-circle-outline',
  today: 'sunny-outline',
  plan: 'restaurant-outline',
  progress: 'stats-chart-outline',
  reminders: 'notifications-outline',
};

function NavCard({ card, onOpen, index }: { card: Extract<Card, { kind: 'nav' }>; onOpen: CardHandlers['onOpenScreen']; index?: number }) {
  const { t } = useI18n();
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  const name = t(`coach.screen.${card.payload.screen}` as StringKey);
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.delay((index ?? 0) * 80)}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('coach.open', { name })}
        onPress={() => onOpen(card.payload.screen)}
        style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.primarySoft }}>
        <Ionicons name={SCREEN_ICONS[card.payload.screen]} size={15} color={colors.primary} />
        <ThemedText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
          {t('coach.open', { name })}
        </ThemedText>
        <Ionicons name="chevron-forward" size={14} color={colors.primary} />
      </AnimatedPressable>
    </Animated.View>
  );
}

function MemoryCard({ card, messageId, onPerform, onCancel, onOpenMemory, index }: Props & { card: Extract<Card, { kind: 'memory' }> }) {
  const { t } = useI18n();
  const { colors, spacing } = useTheme();
  const [busy, setBusy] = useState(false);
  return (
    <Shell icon="bookmark-outline" title={t('coach.memory.ask')} index={index}>
      <ThemedText style={{ fontStyle: 'italic' }}>{`“${card.payload.fact}”`}</ThemedText>
      {card.status === 'confirmed' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs }}>
          <StatusPill ok text={t('coach.memory.saved')} />
          <AnimatedPressable accessibilityRole="link" onPress={onOpenMemory} hitSlop={8}>
            <ThemedText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
              {t('coach.memory.manage')}
            </ThemedText>
          </AnimatedPressable>
        </View>
      ) : card.status === 'cancelled' ? (
        <StatusPill ok={false} text={t('coach.memory.notSaved')} />
      ) : (
        <View style={{ gap: spacing.xs }}>
          {card.status === 'failed' && card.result ? (
            <ThemedText variant="caption" color="textMuted">
              {card.result}
            </ThemedText>
          ) : null}
          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            <Button
              title={t('coach.memory.remember')}
              icon="bookmark"
              loading={busy}
              disabled={messageId === null}
              style={{ flex: 1 }}
              onPress={async () => {
                setBusy(true);
                await onPerform(card);
                setBusy(false);
              }}
            />
            {card.status === 'pending' ? <Button title={t('coach.memory.no')} variant="ghost" disabled={busy} onPress={() => onCancel(card)} /> : null}
          </View>
        </View>
      )}
    </Shell>
  );
}
