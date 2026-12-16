import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Image, View } from 'react-native';

import { Card } from '@/components/Card';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

const MESSAGES = [
  'Looking at your plate…',
  'Finding the foods…',
  'Estimating portions…',
  'Checking our food database…',
  'Adding up the nutrition…',
];

/** Friendly waiting state while the photo is uploaded and analysed. */
export function ScanLoading({ uri }: { uri: string }) {
  const { colors, spacing, radius } = useTheme();
  const [index, setIndex] = useState(0);
  const [pulse] = useState(() => new Animated.Value(0.25));

  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => Math.min(i + 1, MESSAGES.length - 1)), 2200);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.25, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      clearInterval(timer);
      loop.stop();
    };
  }, [pulse]);

  return (
    <Card style={{ alignItems: 'center', gap: spacing.md }}>
      <View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, overflow: 'hidden' }}>
        <Image source={{ uri }} accessibilityLabel="Your meal photo" style={{ width: '100%', height: '100%' }} />
        <Animated.View
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.primary, opacity: pulse }}
        />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      </View>
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: spacing.xxs }}>
        <ThemedText variant="subheading">{MESSAGES[index]}</ThemedText>
        <ThemedText variant="caption" color="textMuted">
          This usually takes a few seconds.
        </ThemedText>
      </View>
    </Card>
  );
}
