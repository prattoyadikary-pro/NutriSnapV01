import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ThemedText } from '@/components/ThemedText';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

type Props = { eaten: number; target: number; size?: number };

/** Big ring: calories eaten against the target, with what's left in the middle. */
export function CalorieRing({ eaten, target, size = 200 }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const stroke = 16;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const progress = target > 0 ? eaten / target : 0;
  const over = eaten > target && target > 0;
  // Over target: the ring stays full in the warning colour.
  const shown = Math.min(progress, 1);
  const remaining = Math.round(target - eaten);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('ring.a11y', {
        eaten: Math.round(eaten),
        target: Math.round(target),
        rest: over ? t('ring.a11yOver', { n: -remaining }) : t('ring.a11yRemaining', { n: remaining }),
      })}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.surfaceMuted} strokeWidth={stroke} fill="none" />
        {shown > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={over ? colors.warning : colors.primary}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - shown)}
            // Start at 12 o'clock.
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <ThemedText variant="display">{Math.abs(remaining).toLocaleString('en-US')}</ThemedText>
      <ThemedText variant="caption" color="textMuted">
        {over ? t('ring.over') : t('ring.remaining')}
      </ThemedText>
      <ThemedText variant="caption" color="textSubtle" style={{ marginTop: 2 }}>
        {Math.round(eaten).toLocaleString('en-US')} / {Math.round(target).toLocaleString('en-US')}
      </ThemedText>
    </View>
  );
}
