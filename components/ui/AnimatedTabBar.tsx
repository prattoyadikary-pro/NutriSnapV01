import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/ThemedText';
import { haptic } from '@/components/ui/AnimatedPressable';
import { Springs } from '@/constants/motion';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

type IconName = keyof typeof Ionicons.glyphMap;

/** Icons per route name: [selected, not selected]. */
export const TAB_ICONS: Record<string, [IconName, IconName]> = {
  index: ['sunny', 'sunny-outline'],
  scan: ['scan-circle', 'scan-circle-outline'],
  plan: ['restaurant', 'restaurant-outline'],
  progress: ['stats-chart', 'stats-chart-outline'],
  coach: ['chatbubbles', 'chatbubbles-outline'],
};

/** True while the on-screen keyboard is open (the floating tab bar hides then). */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

const BAR_PADDING = 6;

/**
 * Floating tab bar: a pill highlight slides to the selected tab and its icon bounces.
 * With Reduce Motion on, the highlight moves without sliding or bouncing.
 */
export function AnimatedTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, radius, spacing, shadow } = useTheme();
  const { reduced } = useMotion();
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const tabWidth = width > 0 ? (width - BAR_PADDING * 2) / count : 0;

  const x = useSharedValue(0);
  useEffect(() => {
    const target = state.index * tabWidth;
    x.value = reduced || tabWidth === 0 ? target : withSpring(target, Springs.gentle);
  }, [state.index, tabWidth, reduced, x]);

  const highlight = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // Don't ride up on top of the keyboard (e.g. while typing to the coach).
  const keyboard = useKeyboardVisible();
  if (keyboard) return null;

  return (
    <View
      style={{
        paddingHorizontal: spacing.md,
        paddingBottom: Math.max(insets.bottom, spacing.xs),
        paddingTop: spacing.xs,
        backgroundColor: 'transparent',
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
      }}
      pointerEvents="box-none">
      <View
        role="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{
          flexDirection: 'row',
          padding: BAR_PADDING,
          borderRadius: radius.xl,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          boxShadow: shadow('lg'),
        }}>
        {tabWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: BAR_PADDING,
                bottom: BAR_PADDING,
                left: BAR_PADDING,
                width: tabWidth,
                borderRadius: radius.xl - BAR_PADDING,
                backgroundColor: colors.primarySoft,
              },
              highlight,
            ]}
          />
        ) : null}
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const { options } = descriptors[route.key];
          const label = typeof options.title === 'string' ? options.title : route.name;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptic('selection');
              navigateToTab(route.key);
            }
          };
          return (
            <TabButton
              key={route.key}
              label={label}
              icons={TAB_ICONS[route.name] ?? ['ellipse', 'ellipse-outline']}
              focused={focused}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              position={`${index + 1} of ${count}`}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabButton({
  label,
  icons,
  focused,
  onPress,
  onLongPress,
  position,
}: {
  label: string;
  icons: [IconName, IconName];
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  position: string;
}) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (focused && !reduced) {
      scale.value = withSequence(withTiming(0.82, { duration: 90 }), withSpring(1, Springs.bouncy));
    }
  }, [focused, reduced, scale]);

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const color = focused ? colors.tabIconSelected : colors.tabIconDefault;

  return (
    <Pressable
      role="tab"
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={Platform.OS === 'ios' ? `${label}, tab, ${position}` : label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, gap: 2, minHeight: 52 }}>
      <Animated.View style={iconStyle}>
        <Ionicons name={focused ? icons[0] : icons[1]} size={24} color={color} />
      </Animated.View>
      <ThemedText variant="caption" numberOfLines={1} style={{ color, fontSize: 12, lineHeight: 16 }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** Space to leave at the bottom of tab screens so content isn't hidden behind the floating bar. */
export const TAB_BAR_SPACE = 96;
