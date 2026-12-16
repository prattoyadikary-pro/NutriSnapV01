import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';

import { useTheme } from '@/lib/useTheme';

/** Animated horizontal progress bar. `progress` runs from 0 to 1. */
export function ProgressBar({ progress }: { progress: number }) {
  const { colors, radius } = useTheme();
  // Created once; useState (not a ref) so it can be read while rendering.
  const [anim] = useState(() => new Animated.Value(progress));

  useEffect(() => {
    Animated.timing(anim, { toValue: progress, duration: 250, useNativeDriver: false }).start();
  }, [anim, progress]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
      style={{ height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
      <Animated.View
        style={{
          height: '100%',
          borderRadius: radius.pill,
          backgroundColor: colors.primary,
          width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
    </View>
  );
}
