import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Springs } from '@/constants/motion';
import type { Achievement } from '@/lib/motivation';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

/** A round badge. Unlocked: coloured gradient that pops in. Locked: soft grey with a small lock (never red). */
export function Badge({ achievement, unlocked, size = 64, index = 0 }: { achievement: Achievement; unlocked: boolean; size?: number; index?: number }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const tone = { green: colors.primary, orange: colors.accent, blue: colors.water, pink: colors.fat }[achievement.tone];
  const icon = achievement.icon as keyof typeof Ionicons.glyphMap;
  const entering = reduced ? undefined : ZoomIn.delay(Math.min(index, 10) * 50).springify().damping(Springs.bouncy.damping).stiffness(Springs.bouncy.stiffness);

  return (
    <Animated.View entering={entering} style={{ width: size, height: size }}>
      {unlocked ? (
        <LinearGradient
          colors={[tone, `${tone}B3`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ flex: 1, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: `${tone}40` }}>
          <Ionicons name={icon} size={size * 0.45} color="#FFFFFF" />
        </LinearGradient>
      ) : (
        <View style={{ flex: 1, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border }}>
          <Ionicons name={icon} size={size * 0.42} color={colors.textSubtle} style={{ opacity: 0.6 }} />
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.34, height: size * 0.34, borderRadius: size, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
            <Ionicons name="lock-closed" size={size * 0.17} color={colors.textSubtle} />
          </View>
        </View>
      )}
    </Animated.View>
  );
}
