import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInLeft, FadeInRight, LinearTransition, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Durations, EASE_IN_OUT, EASE_OUT } from '@/constants/motion';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CoachAvatar, TypingDots } from '@/components/coach/Avatar';
import { AnimatedBackdrop } from '@/components/ui/AnimatedBackdrop';
import { CoachCard, type CardHandlers } from '@/components/coach/Cards';
import { Chip } from '@/components/Chip';
import { ThemedText } from '@/components/ThemedText';
import { AnimatedPressable, haptic } from '@/components/ui/AnimatedPressable';
import { TAB_BAR_SPACE, useKeyboardVisible } from '@/components/ui/AnimatedTabBar';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/lib/auth';
import { clearCoachHistory, loadCoachHistory, sendCoachMessage, type CoachMessage, type PhotoAttachment } from '@/lib/coach';
import { useCoachActions } from '@/lib/coachActions';
import { formatReply, mealToCardItems, plainText, quickReplies, type Card, type Mood } from '@/lib/coachFormat';
import { useDayLog } from '@/lib/foodLog';
import { useI18n, type StringKey } from '@/lib/i18n';
import { localDayKey, type MealType } from '@/lib/meals';
import { calculateTargets } from '@/lib/nutrition';
import { useProfile } from '@/lib/profile';
import { analyzeMealPhoto, deleteMealPhoto, preparePhoto, ScanError, uploadMealPhoto } from '@/lib/scan';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';
import { useTipsSetting } from '@/lib/coachTip';
import { speak, stopSpeaking, useReadAloud, useVoiceInput } from '@/lib/voice';
import { glassesForGoal, useWater } from '@/lib/water';

type Row = CoachMessage & {
  streaming?: boolean;
  notice?: 'limit' | 'error' | 'info';
  localImage?: string;
  /** A failed reply: what to send again with "Try again". */
  retry?: { text: string; attachment?: PhotoAttachment; userRowId: string };
};

const SCREEN_ROUTES = { scan: '/scan', today: '/', plan: '/plan', progress: '/progress', reminders: '/reminders' } as const;

/** The Coach tab: chat with Peter. Replies stream in; tool results show as cards. */
export default function CoachTab() {
  const { t, lang } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { session } = useAuth();
  const { profile } = useProfile();
  const { perform, cancel } = useCoachActions();
  const keyboard = useKeyboardVisible();
  const [readAloud, setReadAloud] = useReadAloud();

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState<Mood>('idle');
  const [remaining, setRemaining] = useState<number | null>(null);
  /** Set when the coach can't be used on this account (under 18): the chat shows why. */
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [tipsOn, setTipsOn] = useTipsSetting();
  const [menuOpen, setMenuOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const voice = useVoiceInput(lang, (text) => setInput((cur) => (cur.trim() ? `${cur.trim()} ${text}` : text)));

  // Data for the quick replies.
  const today = localDayKey(new Date());
  const targets = useMemo(() => (profile ? calculateTargets(profile) : null), [profile]);
  const glasses = useWater(today).glasses;
  const todayLog = useDayLog();
  const replies = quickReplies(new Date().getHours(), {
    meals: todayLog.meals.length,
    glasses,
    waterGoal: targets ? glassesForGoal(targets.waterMl) : 8,
    proteinShare: targets && targets.proteinG > 0 ? todayLog.totals.proteinG / targets.proteinG : null,
  });

  const happy = useCallback(() => {
    setMood('happy');
    if (moodTimer.current) clearTimeout(moodTimer.current);
    moodTimer.current = setTimeout(() => setMood('idle'), 1800);
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError(false);
    loadCoachHistory()
      .then(setRows)
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadCoachHistory()
      .then(setRows)
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
    return () => {
      abort.current?.abort();
      stopSpeaking();
      if (moodTimer.current) clearTimeout(moodTimer.current);
    };
  }, []);

  const updateRow = (id: string, fn: (r: Row) => Row) => setRows((r) => r.map((x) => (x.id === id ? fn(x) : x)));
  const updateCard = (rowId: string, card: Card) => updateRow(rowId, (r) => ({ ...r, cards: r.cards.map((c) => (c.id === card.id ? card : c)) }));

  async function send(text: string, attachment?: PhotoAttachment, userRowId?: string) {
    const message = text.trim();
    if ((!message && !attachment) || (busy && !userRowId)) return;
    haptic('light');
    stopSpeaking();
    if (voice.listening) voice.stop();
    setInput('');
    setBusy(true);
    setMood('thinking');
    const now = new Date().toISOString();
    counter.current += 1;
    const meId = userRowId ?? `me-${counter.current}`;
    const replyId = `reply-${counter.current}`;
    setRows((r) => [
      ...(userRowId ? r.map((x) => (x.id === userRowId ? { ...x, content: message || x.content } : x)) : [...r, { id: meId, dbId: null, role: 'user' as const, content: message, cards: [], createdAt: now }]),
      { id: replyId, dbId: null, role: 'assistant', content: '', cards: [], createdAt: now, streaming: true },
    ]);
    const cards: Card[] = [];
    let reply = '';
    abort.current = new AbortController();

    await sendCoachMessage(
      message,
      lang,
      (e) => {
        if (e.type === 'text') {
          reply += e.text;
          updateRow(replyId, (x) => ({ ...x, content: x.content + e.text }));
        } else if (e.type === 'card') {
          cards.push(e.card);
          updateRow(replyId, (x) => ({ ...x, cards: [...x.cards, e.card] }));
        } else if (e.type === 'done') {
          setRemaining(e.remaining);
          updateRow(replyId, (x) => ({ ...x, dbId: e.messageId, streaming: false }));
          updateRow(meId, (x) => ({ ...x, dbId: e.userMessageId ?? null, cards: e.attachmentCard ? [e.attachmentCard] : x.cards }));
        } else if (e.type === 'limit') {
          setRemaining(0);
          updateRow(replyId, (x) => ({ ...x, content: e.message, streaming: false, notice: 'limit' }));
        } else if (e.type === 'unavailable') {
          setUnavailable(e.message);
          updateRow(replyId, (x) => ({ ...x, content: e.message, streaming: false, notice: 'info' }));
        } else if (e.type === 'error') {
          // Keep any text that arrived; otherwise show the friendly message with "Try again".
          updateRow(replyId, (x) =>
            x.content || x.cards.length ? { ...x, streaming: false } : { ...x, content: e.message, streaming: false, notice: 'error', retry: { text: message, attachment, userRowId: meId } },
          );
        }
      },
      { signal: abort.current.signal, attachment },
    );
    setBusy(false);
    updateRow(replyId, (x) => ({ ...x, streaming: false }));
    if (cards.length) happy();
    else setMood('idle');
    if (readAloud && reply.trim()) speak(plainText(reply), lang);
    // open_screen: go there once the reply is in.
    const nav = cards.find((c): c is Extract<Card, { kind: 'nav' }> => c.kind === 'nav');
    if (nav) setTimeout(() => router.navigate(SCREEN_ROUTES[nav.payload.screen]), 700);
  }

  /** Send a failed message again (removes the failed attempt first). */
  function retry(row: Row) {
    if (!row.retry || busy) return;
    const { text, attachment, userRowId } = row.retry;
    setRows((r) => r.filter((x) => x.id !== row.id && (attachment ? true : x.id !== userRowId)));
    void send(text, attachment, attachment ? userRowId : undefined);
  }

  /** Attach a meal photo: analysed by the scanner (its own key and daily limit), then discussed. */
  function attachPhoto() {
    if (busy) return;
    Alert.alert(t('coach.photoTitle'), t('coach.photoText'), [
      { text: t('coach.takePhoto'), onPress: () => pickPhoto('camera') },
      { text: t('coach.choosePhoto'), onPress: () => pickPhoto('library') },
      { text: t('coach.cancel'), style: 'cancel' },
    ]);
  }

  async function pickPhoto(from: 'camera' | 'library') {
    const userId = session?.user.id;
    if (!userId) return;
    const perm = from === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.show(t('coach.photoPermission'), 'info');
      return;
    }
    const result = from === 'camera' ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return;
    const text = input.trim();
    setInput('');
    counter.current += 1;
    const meId = `me-${counter.current}`;
    setRows((r) => [...r, { id: meId, dbId: null, role: 'user', content: text, cards: [], createdAt: new Date().toISOString(), localImage: asset.uri, streaming: true }]);
    setBusy(true);
    setMood('thinking');
    let path: string | null = null;
    try {
      const base64 = await preparePhoto(asset.uri, asset.width, asset.height);
      path = await uploadMealPhoto(base64, userId);
      const analysis = await analyzeMealPhoto(path);
      updateRow(meId, (x) => ({ ...x, streaming: false }));
      if (!analysis.isFood || !analysis.items.length) {
        deleteMealPhoto(path);
        setRows((r) => [...r, { id: `info-${meId}`, dbId: null, role: 'assistant', content: t('coach.notFood'), cards: [], createdAt: '', notice: 'info' }]);
        setBusy(false);
        setMood('idle');
        return;
      }
      setBusy(false);
      await send(text || t('coach.photoQuestion'), { photo_path: path, items: mealToCardItems(analysis.items) }, meId);
    } catch (e) {
      if (path) deleteMealPhoto(path);
      updateRow(meId, (x) => ({ ...x, streaming: false }));
      setRows((r) => [
        ...r,
        { id: `info-${meId}`, dbId: null, role: 'assistant', content: e instanceof ScanError ? e.message : t('coach.photoFailed'), cards: [], createdAt: '', notice: 'info' },
      ]);
      setBusy(false);
      setMood('idle');
    }
  }

  function confirmClear() {
    setMenuOpen(false);
    Alert.alert(t('coach.clearTitle'), t('coach.clearText'), [
      { text: t('coach.cancel'), style: 'cancel' },
      {
        text: t('coach.clear'),
        style: 'destructive',
        onPress: async () => {
          try {
            abort.current?.abort();
            stopSpeaking();
            await clearCoachHistory();
            setRows([]);
          } catch {
            toast.show(t('coach.clearFailed'), 'error');
          }
        },
      },
    ]);
  }

  const handlersFor = (row: Row): CardHandlers => ({
    onPerform: async (card: Card, mealType?: MealType) => {
      const out = await perform(card, row.dbId, mealType);
      if (out.ok) {
        updateCard(row.id, { ...card, status: 'confirmed', result: out.result });
        haptic('success');
        happy();
        return null;
      }
      updateCard(row.id, { ...card, status: 'failed', result: out.error });
      toast.show(out.error, 'error');
      return out.error;
    },
    onCancel: (card: Card) => {
      cancel(card, row.dbId);
      updateCard(row.id, { ...card, status: 'cancelled' });
    },
    onOpenScreen: (screen) => router.navigate(SCREEN_ROUTES[screen]),
    onUpdate: (card: Card) => updateCard(row.id, card),
    onOpenMemory: () => router.push('/coach-memory'),
  });

  async function copy(row: Row) {
    if (!row.content) return;
    await Clipboard.setStringAsync(row.role === 'assistant' ? plainText(row.content) : row.content);
    haptic('selection');
    toast.show(t('coach.copied'), 'success');
  }

  const greeting: Row = { id: 'greeting', dbId: null, role: 'assistant', content: t('coach.greeting', { name: profile?.name ?? '' }), cards: [], createdAt: '' };
  const data = [greeting, ...rows].reverse();
  const showSend = input.trim().length > 0 || !voice.supported;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AnimatedBackdrop />
      {/* Header */}
      <View style={{ paddingTop: insets.top + spacing.xs, paddingHorizontal: spacing.md, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
        <CoachAvatar mood={voice.listening ? 'thinking' : mood} />
        <View style={{ flex: 1 }}>
          <ThemedText variant="heading">{t('coach.title')}</ThemedText>
          <Animated.View key={busy ? 'b' : voice.listening ? 'l' : 'i'} entering={FadeIn.duration(200)}>
            <ThemedText variant="caption" color={busy || voice.listening ? 'primary' : 'textMuted'}>
              {voice.listening ? t('coach.listening') : busy ? t('coach.thinking') : t('coach.subtitle')}
            </ThemedText>
          </Animated.View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('coach.menu')} hitSlop={10} onPress={() => setMenuOpen(true)} style={{ padding: 6 }}>
          <Ionicons name="ellipsis-horizontal-circle-outline" size={26} color={colors.textMuted} />
        </Pressable>
      </View>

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
          inverted
          data={data}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          renderItem={({ item }) => <Message row={item} handlers={handlersFor(item)} onCopy={() => copy(item)} onRetry={() => retry(item)} busy={busy} />}
        />
      )}

      {/* Quick replies */}
      {!busy && !voice.listening && !input && !unavailable && remaining !== 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: spacing.md, paddingVertical: spacing.xs, gap: spacing.xs }}>
          {replies.map((k, i) => (
            <Animated.View key={k} entering={FadeInRight.delay(i * 60)}>
              <Chip label={t(`coach.qr.${k}` as StringKey)} onPress={() => send(t(`coach.qr.${k}` as StringKey))} />
            </Animated.View>
          ))}
        </ScrollView>
      ) : null}

      {/* Composer (or a friendly note when the coach can't be used right now) */}
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: keyboard ? spacing.xs : TAB_BAR_SPACE + Math.max(insets.bottom - 8, 0), gap: 4, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
        {unavailable || remaining === 0 ? (
          <Animated.View entering={FadeIn} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.accentSoft }}>
            <Ionicons name={unavailable ? 'information-circle-outline' : 'moon-outline'} size={20} color={colors.accentText} />
            <ThemedText variant="caption" style={{ flex: 1, color: colors.accentText }}>
              {unavailable ? t('coach.unavailableNote') : t('coach.limitNote')}
            </ThemedText>
          </Animated.View>
        ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs }}>
          <RoundButton icon="camera-outline" label={t('coach.attach')} onPress={attachPhoto} disabled={busy} subtle />
          <TextInput
            value={voice.listening ? voice.transcript || input : input}
            onChangeText={setInput}
            editable={!voice.listening}
            placeholder={voice.listening ? t('coach.listening') : t('coach.placeholder')}
            placeholderTextColor={colors.textSubtle}
            multiline
            maxLength={2000}
            accessibilityLabel={t('coach.placeholder')}
            style={{ flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.lg, paddingHorizontal: spacing.sm + 4, paddingTop: 11, paddingBottom: 11, backgroundColor: colors.surfaceMuted, color: colors.text, fontSize: 16 }}
          />
          {voice.listening ? (
            <MicPulse onPress={voice.stop} label={t('coach.stopListening')} />
          ) : showSend ? (
            <RoundButton icon="arrow-up" label={t('coach.send')} onPress={() => send(input)} disabled={busy || !input.trim()} loading={busy} />
          ) : (
            <RoundButton icon="mic" label={t('coach.mic')} onPress={voice.start} disabled={busy} />
          )}
        </View>
        )}
        {voice.error ? (
          <ThemedText variant="caption" color="textMuted" style={{ textAlign: 'center' }}>
            {voice.error === 'permission' ? t('coach.micPermission') : t('coach.micUnavailable')}
          </ThemedText>
        ) : null}
        <ThemedText variant="caption" color="textSubtle" style={{ textAlign: 'center', fontSize: 11 }}>
          {remaining !== null ? `${t('coach.remaining', { n: remaining })} · ` : ''}
          {t('coach.disclaimer')}
        </ThemedText>
      </View>

      <ChatMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        readAloud={readAloud}
        onReadAloud={setReadAloud}
        tips={tipsOn}
        onTips={setTipsOn}
        onMemory={() => {
          setMenuOpen(false);
          router.push('/coach-memory');
        }}
        canClear={rows.length > 0}
        onClear={confirmClear}
        top={insets.top + 56}
      />
    </KeyboardAvoidingView>
  );
}

function RoundButton({ icon, label, onPress, disabled, loading, subtle }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean; loading?: boolean; subtle?: boolean }) {
  const { colors } = useTheme();
  const bg = subtle ? colors.surfaceMuted : disabled ? colors.surfaceMuted : colors.primary;
  const fg = subtle ? colors.textMuted : disabled ? colors.textSubtle : colors.onPrimary;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled}
      onPress={onPress}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, opacity: subtle && disabled ? 0.5 : 1 }}>
      {loading ? <ActivityIndicator size="small" color={colors.textMuted} /> : <Ionicons name={icon} size={22} color={fg} />}
    </AnimatedPressable>
  );
}

/** Stop button with a soft pulsing ring while listening. */
function MicPulse({ onPress, label }: { onPress: () => void; label: string }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const ring = useSharedValue(1);
  useEffect(() => {
    if (!reduced) ring.value = withRepeat(withTiming(1.35, { duration: 700 }), -1, true);
  }, [reduced, ring]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: ring.value }], opacity: 1.6 - ring.value }));
  return (
    <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft }, style]} />
      <AnimatedPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
        <Ionicons name="stop" size={18} color={colors.onPrimary} />
      </AnimatedPressable>
    </View>
  );
}

function Message({ row, handlers, onCopy, onRetry, busy }: { row: Row; handlers: CardHandlers; onCopy: () => void; onRetry: () => void; busy: boolean }) {
  const { t } = useI18n();
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const mine = row.role === 'user';
  const bg = mine ? colors.primary : row.notice === 'limit' || row.notice === 'info' ? colors.accentSoft : colors.surface;
  const fg = mine ? colors.onPrimary : colors.text;
  const waiting = row.streaming && !row.content && !row.cards.length && !mine;

  return (
    <Animated.View
      entering={reduced ? undefined : (mine ? FadeInRight : FadeInLeft).duration(Durations.normal).easing(EASE_OUT)}
      layout={reduced ? undefined : LinearTransition.duration(Durations.normal).easing(EASE_IN_OUT)}
      style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 6 }}>
      {row.localImage ? (
        <Animated.View entering={reduced ? undefined : FadeIn.duration(Durations.normal).easing(EASE_OUT)} style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
          <Image source={{ uri: row.localImage }} style={{ width: 180, height: 180 }} contentFit="cover" accessibilityLabel={t('coach.photoMeal')} />
          {row.streaming ? (
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)', gap: 6 }}>
              <ActivityIndicator color="#fff" />
              <ThemedText variant="caption" style={{ color: '#fff' }}>
                {t('coach.analysing')}
              </ThemedText>
            </View>
          ) : null}
        </Animated.View>
      ) : null}
      {waiting ? (
        <TypingDots label={t('coach.thinking')} />
      ) : row.content ? (
        <Pressable
          onLongPress={onCopy}
          delayLongPress={350}
          accessibilityHint={t('coach.copyHint')}
          style={{
            maxWidth: '86%',
            backgroundColor: bg,
            paddingHorizontal: spacing.sm + 4,
            paddingVertical: spacing.sm,
            borderRadius: radius.lg,
            borderBottomRightRadius: mine ? 6 : radius.lg,
            borderBottomLeftRadius: mine ? radius.lg : 6,
            borderWidth: mine ? 0 : 1,
            borderColor: colors.border,
          }}>
          <ThemedText style={{ color: fg }}>
            {mine
              ? row.content
              : formatReply(row.content).map((s, i) => (
                  <ThemedText key={i} variant={s.bold ? 'bodyStrong' : 'body'} style={{ color: fg }}>
                    {s.text}
                  </ThemedText>
                ))}
            {row.streaming && !mine ? <ThemedText style={{ color: colors.primary }}> ▍</ThemedText> : null}
          </ThemedText>
        </Pressable>
      ) : null}
      {row.retry ? <Chip label={t('coach.retry')} onPress={onRetry} disabled={busy} /> : null}
      {row.cards.length ? (
        <View style={{ width: '92%', gap: spacing.xs }}>
          {row.cards.map((c, i) => (
            <CoachCard key={c.id} card={c} messageId={row.dbId} index={i} fresh={row.id.startsWith('reply-')} {...handlers} />
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

type MenuProps = {
  open: boolean;
  onClose: () => void;
  readAloud: boolean;
  onReadAloud: (v: boolean) => void;
  tips: boolean;
  onTips: (v: boolean) => void;
  onMemory: () => void;
  canClear: boolean;
  onClear: () => void;
  top: number;
};

function ChatMenu({ open, onClose, readAloud, onReadAloud, tips, onTips, onMemory, canClear, onClear, top }: MenuProps) {
  const { t } = useI18n();
  const { colors, spacing, radius, shadow } = useTheme();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t('coach.closeMenu')}>
        <Animated.View
          entering={FadeIn.duration(Durations.normal).easing(EASE_OUT)}
          style={[{ position: 'absolute', top, right: spacing.md, width: 270, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.xs, boxShadow: shadow('lg') }]}>
          <Pressable onPress={() => onReadAloud(!readAloud)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }} accessibilityRole="switch" accessibilityState={{ checked: readAloud }}>
            <Ionicons name="volume-high-outline" size={20} color={colors.text} />
            <ThemedText style={{ flex: 1 }}>{t('coach.readAloud')}</ThemedText>
            <Switch value={readAloud} onValueChange={onReadAloud} trackColor={{ true: colors.primary }} />
          </Pressable>
          <Pressable onPress={() => onTips(!tips)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }} accessibilityRole="switch" accessibilityState={{ checked: tips }}>
            <Ionicons name="bulb-outline" size={20} color={colors.text} />
            <ThemedText style={{ flex: 1 }}>{t('coach.tipsSetting')}</ThemedText>
            <Switch value={tips} onValueChange={onTips} trackColor={{ true: colors.primary }} />
          </Pressable>
          <Pressable onPress={onMemory} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 }} accessibilityRole="button">
            <Ionicons name="bookmark-outline" size={20} color={colors.text} />
            <ThemedText style={{ flex: 1 }}>{t('screen.memory')}</ThemedText>
            <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
          </Pressable>
          <Pressable
            disabled={!canClear}
            onPress={onClear}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, opacity: canClear ? 1 : 0.4 }}
            accessibilityRole="button">
            <Ionicons name="trash-outline" size={20} color={colors.text} />
            <ThemedText>{t('coach.clear')}</ThemedText>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

/**
 * If something in the chat crashes, only this tab shows a friendly message: the other tabs keep
 * working (expo-router renders this instead of the screen).
 */
export function ErrorBoundary({ retry }: { error: Error; retry: () => Promise<void> }) {
  const { t } = useI18n();
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md, backgroundColor: colors.background }}>
      <CoachAvatar mood="idle" size={64} />
      <ThemedText variant="heading" style={{ textAlign: 'center' }}>
        {t('coach.crashTitle')}
      </ThemedText>
      <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
        {t('coach.crashText')}
      </ThemedText>
      <Chip label={t('coach.retry')} onPress={() => void retry()} />
    </View>
  );
}
