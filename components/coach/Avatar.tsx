import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Springs } from '@/constants/motion';
import type { Mood } from '@/lib/coachFormat';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/**
 * Peter's face. idle: breathes softly and blinks now and then. thinking: eyes look up and a small
 * dot circles. happy: a little hop with smiling eyes.
 */
export function CoachAvatar({ mood, size = 44 }: { mood: Mood; size?: number }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const breathe = useSharedValue(1);
  const blink = useSharedValue(1);
  const look = useSharedValue(0);
  const hop = useSharedValue(0);
  const orbit = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    breathe.value = withRepeat(withTiming(1.04, { duration: 1800, easing: Easing.inOut(Easing.sin) }), -1, true);
    blink.value = withRepeat(withSequence(withDelay(3200, withTiming(0.1, { duration: 70 })), withTiming(1, { duration: 90 })), -1, false);
    return () => {
      cancelAnimation(breathe);
      cancelAnimation(blink);
    };
  }, [reduced, breathe, blink]);

  useEffect(() => {
    look.value = reduced ? (mood === 'thinking' ? 1 : 0) : withSpring(mood === 'thinking' ? 1 : 0, Springs.snappy);
    if (mood === 'thinking' && !reduced) {
      orbit.value = 0;
      orbit.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(orbit);
      orbit.value = 0;
    }
    if (mood === 'happy' && !reduced) hop.value = withSequence(withSpring(-6, Springs.bouncy), withSpring(0, Springs.bouncy));
  }, [mood, reduced, look, orbit, hop]);

  const body = useAnimatedStyle(() => ({ transform: [{ translateY: hop.value }, { scale: breathe.value }] }));
  const eyes = useAnimatedStyle(() => ({ transform: [{ translateY: -look.value * size * 0.06 }, { scaleY: blink.value }] }));
  const dot = useAnimatedStyle(() => ({
    opacity: mood === 'thinking' ? 1 : 0,
    transform: [{ rotate: `${orbit.value * 360}deg` }],
  }));

  const eyeW = size * 0.11;
  const happy = mood === 'happy';
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      <Animated.View style={[{ width: size, height: size }, body]}>
        <LinearGradient
          colors={[colors.primary, colors.accent]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ flexDirection: 'row', gap: size * 0.16, marginTop: -size * 0.04 }, eyes]}>
            {[0, 1].map((i) => (
              <View
                key={i}
                style={
                  happy
                    ? { width: eyeW * 1.5, height: eyeW * 0.9, borderTopLeftRadius: eyeW, borderTopRightRadius: eyeW, borderWidth: 2, borderBottomWidth: 0, borderColor: '#fff' }
                    : { width: eyeW, height: eyeW * 1.35, borderRadius: eyeW, backgroundColor: '#fff' }
                }
              />
            ))}
          </Animated.View>
          <View
            style={{
              marginTop: size * 0.08,
              width: happy ? size * 0.3 : size * 0.22,
              height: happy ? size * 0.13 : size * 0.08,
              borderBottomLeftRadius: size * 0.2,
              borderBottomRightRadius: size * 0.2,
              borderWidth: 2,
              borderTopWidth: 0,
              borderColor: '#fff',
            }}
          />
        </LinearGradient>
      </Animated.View>
      {/* Thinking: a small dot circling the face. */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, dot]}>
        <View style={{ position: 'absolute', top: -3, left: size / 2 - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.background }} />
      </Animated.View>
    </View>
  );
}

/** Three dots that bounce one after another while Peter starts to answer. */
export function TypingDots({ label }: { label: string }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        gap: 5,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm + 4,
        borderRadius: radius.lg,
        borderBottomLeftRadius: 6,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} />
      ))}
    </View>
  );
}

function Dot({ index }: { index: number }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    y.value = withDelay(
      index * 140,
      withRepeat(withSequence(withTiming(-5, { duration: 260, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }), withTiming(0, { duration: 280 })), -1, false),
    );
    return () => cancelAnimation(y);
  }, [index, reduced, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textSubtle }, style]} />;
}
