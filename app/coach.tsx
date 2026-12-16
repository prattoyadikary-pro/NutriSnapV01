import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { useAuth } from '@/lib/auth';
import { clearCoachHistory, loadCoachHistory, sendCoachMessage, type CoachAction, type CoachMessage } from '@/lib/coach';
import { formatReply } from '@/lib/coachFormat';
import { useFoodLog } from '@/lib/foodLog';
import { useI18n, type StringKey } from '@/lib/i18n';
import { localDayKey } from '@/lib/meals';
import { useProfile } from '@/lib/profile';
import { reloadReminderSettings } from '@/lib/reminderSettings';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';
import { reloadWater } from '@/lib/water';

const ACTION_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  log_water: 'water',
  log_meal: 'restaurant',
  log_weight: 'scale-outline',
  update_reminder: 'notifications',
  search_food: 'search',
  get_history: 'stats-chart',
};

type Row = CoachMessage & { streaming?: boolean; notice?: 'limit' | 'error' };

/** Chat with Nuri. Replies stream in word by word; actions Nuri takes show as small chips. */
export default function CoachScreen() {
  const { t, lang } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { profile } = useProfile();
  const { refresh: refreshMeals } = useFoodLog();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const counter = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      setRows(await loadCoachHistory());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCoachHistory()
      .then(setRows)
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
    return () => abort.current?.abort();
  }, []);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    haptic('light');
    setInput('');
    setBusy(true);
    const now = new Date().toISOString();
    counter.current += 1;
    const replyId = `reply-${counter.current}`;
    setRows((r) => [
      ...r,
      { id: `me-${counter.current}`, role: 'user', content: message, actions: [], createdAt: now },
      { id: replyId, role: 'assistant', content: '', actions: [], createdAt: now, streaming: true },
    ]);
    const update = (fn: (row: Row) => Row) => setRows((r) => r.map((x) => (x.id === replyId ? fn(x) : x)));
    const done: CoachAction[] = [];
    abort.current = new AbortController();

    await sendCoachMessage(
      message,
      lang,
      (e) => {
        if (e.type === 'text') update((x) => ({ ...x, content: x.content + e.text }));
        else if (e.type === 'action') {
          done.push(e);
          update((x) => ({ ...x, actions: [...x.actions, e] }));
        } else if (e.type === 'done') {
          setRemaining(e.remaining);
          update((x) => ({ ...x, streaming: false }));
        } else if (e.type === 'limit') {
          setRemaining(0);
          update((x) => ({ ...x, content: e.message, streaming: false, notice: 'limit' }));
        } else if (e.type === 'error') update((x) => ({ ...x, content: x.content || e.message, streaming: false, notice: x.content ? undefined : 'error' }));
      },
      abort.current.signal,
    );
    setBusy(false);
    update((x) => ({ ...x, streaming: false }));

    // Show what Nuri changed everywhere in the app.
    const did = (n: string) => done.some((a) => a.ok && a.name === n);
    if (did('log_meal')) refreshMeals();
    if (did('log_water')) reloadWater(localDayKey(new Date()));
    if (did('update_reminder') && session) reloadReminderSettings(session.user.id);
    if (done.some((a) => a.ok)) haptic('success');
  }

  function confirmClear() {
    Alert.alert(t('coach.clearTitle'), t('coach.clearText'), [
      { text: t('coach.cancel'), style: 'cancel' },
      {
        text: t('coach.clear'),
        style: 'destructive',
        onPress: async () => {
          try {
            await clearCoachHistory();
            setRows([]);
          } catch {
            setLoadError(true);
          }
        },
      },
    ]);
  }

  const greeting: Row = { id: 'greeting', role: 'assistant', content: t('coach.greeting', { name: profile?.name ?? '' }), actions: [], createdAt: '' };
  const data = [greeting, ...rows];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          headerRight: () =>
            rows.length ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('coach.clear')} hitSlop={10} onPress={confirmClear}>
                <Ionicons name="trash-outline" size={22} color={colors.textMuted} />
              </Pressable>
            ) : null,
        }}
      />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : loadError && rows.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md }}>
          <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
            {t('coach.loadFailed')}
          </ThemedText>
          <Chip label={t('coach.retry')} onPress={load} />
        </View>
      ) : (
        <FlatList
          // Newest at the bottom, list starts there.
          inverted
          data={[...data].reverse()}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            rows.length === 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
                {([1, 2, 3, 4] as const).map((n) => (
                  <Chip key={n} label={t(`coach.suggest.${n}`)} onPress={() => send(t(`coach.suggest.${n}`))} />
                ))}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <Bubble row={item} />}
        />
      )}

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: Math.max(insets.bottom, spacing.sm), gap: 4, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
        <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
          {remaining !== null ? `${t('coach.remaining', { n: remaining })} · ` : ''}
          {t('coach.disclaimer')}
        </ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={t('coach.placeholder')}
            placeholderTextColor={colors.textSubtle}
            multiline
            maxLength={2000}
            accessibilityLabel={t('coach.placeholder')}
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              borderRadius: radius.md,
              paddingHorizontal: spacing.sm + 2,
              paddingTop: 11,
              paddingBottom: 11,
              backgroundColor: colors.surfaceMuted,
              color: colors.text,
              fontSize: 16,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('coach.send')}
            disabled={busy || !input.trim()}
            onPress={() => send(input)}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: busy || !input.trim() ? colors.surfaceMuted : pressed ? colors.primaryPressed : colors.primary,
            })}>
            {busy ? <ActivityIndicator size="small" color={colors.textMuted} /> : <Ionicons name="arrow-up" size={22} color={input.trim() ? colors.onPrimary : colors.textSubtle} />}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ row }: { row: Row }) {
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const mine = row.role === 'user';
  const bg = mine ? colors.primary : row.notice === 'limit' ? colors.accentSoft : colors.surface;
  const fg = mine ? colors.onPrimary : colors.text;

  return (
    <Animated.View
      entering={reduced ? undefined : FadeInDown.duration(220)}
      layout={reduced ? undefined : LinearTransition}
      style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: 6 }}>
      {row.actions.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {row.actions.map((a, i) => (
            <Animated.View
              key={i}
              entering={reduced ? undefined : FadeIn}
              accessible
              accessibilityLabel={a.ok ? t(`coach.action.${a.name}` as StringKey) : t('coach.actionFailed')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: a.ok ? colors.primarySoft : colors.surfaceMuted }}>
              <Ionicons name={ACTION_ICONS[a.name] ?? 'flash'} size={13} color={a.ok ? colors.primary : colors.textMuted} />
              <ThemedText variant="caption" style={{ color: a.ok ? colors.primary : colors.textMuted }}>
                {a.ok ? (t(`coach.action.${a.name}` as StringKey) ?? a.detail) : t('coach.actionFailed')}
              </ThemedText>
            </Animated.View>
          ))}
        </View>
      ) : null}
      {row.content || !row.streaming ? (
        <View
          style={{
            backgroundColor: bg,
            paddingHorizontal: spacing.sm + 4,
            paddingVertical: spacing.sm,
            borderRadius: radius.lg,
            borderBottomRightRadius: mine ? 6 : radius.lg,
            borderBottomLeftRadius: mine ? radius.lg : 6,
            borderWidth: mine ? 0 : 1,
            borderColor: colors.border,
          }}>
          <ThemedText style={{ color: fg }} selectable>
            {mine
              ? row.content
              : formatReply(row.content).map((s, i) => (
                  <ThemedText key={i} variant={s.bold ? 'bodyStrong' : 'body'} style={{ color: fg }}>
                    {s.text}
                  </ThemedText>
                ))}
            {row.streaming ? <ThemedText style={{ color: colors.textSubtle }}> ▍</ThemedText> : null}
          </ThemedText>
        </View>
      ) : (
        <Typing />
      )}
    </Animated.View>
  );
}

/** Three softly pulsing dots while Nuri starts to answer. */
function Typing() {
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const pulse = useSharedValue(0.4);
  useEffect(() => {
    if (!reduced) pulse.value = withRepeat(withTiming(1, { duration: 600 }), -1, true);
  }, [pulse, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <View
      accessibilityLabel={t('coach.thinking')}
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', gap: 5, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textSubtle }, style]} />
      ))}
    </View>
  );
}
