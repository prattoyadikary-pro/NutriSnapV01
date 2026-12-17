import { Ionicons } from '@expo/vector-icons';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInUp, SlideOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { Durations, EASE_OUT } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type ToastKind = 'success' | 'info' | 'error';
type ToastItem = { id: number; message: string; kind: ToastKind };

const ToastContext = createContext<{ show: (message: string, kind?: ToastKind) => void } | null>(null);

const ICONS: Record<ToastKind, keyof typeof Ionicons.glyphMap> = {
  success: 'checkmark-circle',
  info: 'information-circle',
  error: 'alert-circle',
};

/** Small message at the top of the screen, e.g. "Added to Today". Disappears after a few seconds. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(0);

  const show = useCallback((message: string, kind: ToastKind = 'success') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: nextId.current++, message, kind });
    haptic(kind === 'error' ? 'warning' : kind === 'success' ? 'success' : 'selection');
    AccessibilityInfo.announceForAccessibility(message);
    timer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ toast }: { toast: ToastItem }) {
  const { colors, spacing, radius, shadow } = useTheme();
  const { reduced } = useMotion();
  const insets = useSafeAreaInsets();
  const tint = toast.kind === 'error' ? colors.danger : toast.kind === 'success' ? colors.success : colors.primary;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + spacing.xs, left: spacing.md, right: spacing.md, alignItems: 'center' }}>
      <Animated.View
        entering={reduced ? FadeIn : SlideInUp.duration(Durations.normal).easing(EASE_OUT)}
        exiting={reduced ? FadeOut : SlideOutUp.duration(220)}
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          maxWidth: 480,
          paddingVertical: spacing.sm,
          paddingHorizontal: spacing.md,
          borderRadius: radius.pill,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          boxShadow: shadow('lg'),
        }}>
        <Ionicons name={ICONS[toast.kind]} size={20} color={tint} />
        <ThemedText variant="bodyStrong" style={{ flexShrink: 1 }}>
          {toast.message}
        </ThemedText>
      </Animated.View>
    </View>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
