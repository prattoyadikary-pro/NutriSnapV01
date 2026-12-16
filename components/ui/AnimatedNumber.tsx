import { useEffect } from 'react';
import { TextInput, type TextStyle } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';

import { Durations, Timings } from '@/constants/motion';
import { SystemFont, SystemWeights, type ThemeColors, type TypographyVariant } from '@/constants/theme';
import { useLang } from '@/lib/i18n';
import { useMotion } from '@/lib/useMotion';
import { useTheme } from '@/lib/useTheme';

// A read-only TextInput lets the UI thread update the text every frame without React re-renders.
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
Animated.addWhitelistedNativeProps?.({ text: true });

type Props = {
  value: number;
  /** Decimal places shown. */
  decimals?: number;
  prefix?: string;
  suffix?: string;
  variant?: TypographyVariant;
  color?: keyof ThemeColors;
  style?: TextStyle;
  /** Count up from 0 the first time instead of from the current value. */
  fromZero?: boolean;
  duration?: number;
  accessibilityLabel?: string;
};

function formatNumber(n: number, decimals: number): string {
  'worklet';
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  let out = '';
  for (let i = 0; i < int.length; i++) {
    if (i > 0 && (int.length - i) % 3 === 0) out += ',';
    out += int[i];
  }
  return (n < 0 ? '-' : '') + out + (frac ? `.${frac}` : '');
}

/** A number that counts smoothly to its new value (instantly with Reduce Motion). */
export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  variant = 'body',
  color = 'text',
  style,
  fromZero = true,
  duration = Durations.fill,
  accessibilityLabel,
}: Props) {
  const { colors, typography } = useTheme();
  const { reduced } = useMotion();
  const lang = useLang();
  const shown = useSharedValue(fromZero ? 0 : value);

  useEffect(() => {
    shown.value = reduced ? value : withTiming(value, { ...Timings.fill, duration });
  }, [value, reduced, duration, shown]);

  const animatedProps = useAnimatedProps(() => {
    const text = `${prefix}${formatNumber(shown.value, decimals)}${suffix}`;
    return { text, defaultValue: text } as never;
  });

  const final = `${prefix}${formatNumber(value, decimals)}${suffix}`;
  return (
    <AnimatedTextInput
      editable={false}
      underlineColorAndroid="transparent"
      defaultValue={final}
      animatedProps={animatedProps}
      accessibilityLabel={accessibilityLabel ?? final}
      accessible
      importantForAccessibility="yes"
      style={[
        typography[variant],
        lang === 'bn' ? { fontFamily: SystemFont, fontWeight: SystemWeights[variant] } : null,
        { color: colors[color], padding: 0, margin: 0, includeFontPadding: false },
        style,
      ]}
    />
  );
}
