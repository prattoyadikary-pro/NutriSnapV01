import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

const MESSAGES = [
  'Looking at your plate…',
  'Finding the foods…',
  'Estimating portions…',
  'Checking our food database…',
  'Adding up the nutrition…',
];

const LINE = 70; // height of the glowing band, in px

/** Waiting state while the photo is analysed: a scanning line sweeps over the photo. */
export function ScanLoading({ uri }: { uri: string }) {
  const { colors, spacing, radius } = useTheme();
  const { reduced } = useMotion();
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState(0);
  const sweep = useSharedValue(0);

  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => Math.min(i + 1, MESSAGES.length - 1)), 2200);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (height === 0) return;
    // Reduce Motion: a soft pulse instead of the moving line. Both run on the UI thread.
    sweep.value = reduced
      ? withRepeat(withTiming(1, { duration: 900 }), -1, true)
      : withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(sweep);
  }, [reduced, height, sweep]);

  const lineStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -LINE / 2 + sweep.value * height }] }));
  const pulseStyle = useAnimatedStyle(() => ({ opacity: 0.15 + sweep.value * 0.25 }));

  return (
    <Card style={{ alignItems: 'center', gap: spacing.md }}>
      <View
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceMuted }}>
        <Image source={{ uri }} accessibilityLabel="Your meal photo" contentFit="cover" style={StyleSheet.absoluteFill} />
        {/* Slight dim so the green line stands out on any photo. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5, 46, 22, 0.25)' }]} />
        {reduced ? (
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.primary }, pulseStyle]} />
        ) : (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, height: LINE }, lineStyle]}>
            <LinearGradient
              colors={['rgba(74,222,128,0)', 'rgba(74,222,128,0.45)', 'rgba(74,222,128,0)']}
              style={StyleSheet.absoluteFill}
            />
            <View style={{ position: 'absolute', top: LINE / 2 - 1.5, left: 0, right: 0, height: 3, backgroundColor: '#4ADE80', boxShadow: '0px 0px 12px rgba(74,222,128,0.9)' }} />
          </Animated.View>
        )}
        <Corners />
      </View>
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: spacing.xxs, minHeight: 48 }}>
        {/* Keyed by message: the old one slides up and out, the new one rises in. */}
        <Animated.View key={index} entering={reduced ? FadeIn : FadeInDown.duration(280)} exiting={reduced ? FadeOut : FadeOutUp.duration(180)}>
          <ThemedText variant="subheading" style={{ textAlign: 'center' }}>
            {MESSAGES[index]}
          </ThemedText>
        </Animated.View>
        <ThemedText variant="caption" color="textMuted">
          This usually takes a few seconds.
        </ThemedText>
      </View>
    </Card>
  );
}

/** Viewfinder corner brackets over the photo. */
function Corners() {
  const size = 26;
  const w = 4;
  const c = '#FFFFFF';
  const base = { position: 'absolute' as const, width: size, height: size, borderColor: c };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: 14 }]}>
      <View style={[base, { top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: 10 }]} />
      <View style={[base, { top: 0, right: 0, borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: 10 }]} />
      <View style={[base, { bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: 10 }]} />
      <View style={[base, { bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: 10 }]} />
    </View>
  );
}
