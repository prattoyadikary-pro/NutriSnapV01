import { forwardRef, useState, type ReactNode } from 'react';
import { TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

type Props = TextInputProps & {
  label?: string;
  /** Unit shown inside the field on the right, e.g. "cm". */
  suffix?: string;
  error?: string | null;
  /** Use a large font for short numeric answers. */
  large?: boolean;
  /** Extra control inside the field on the right, e.g. a show-password button. */
  accessory?: ReactNode;
};

export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, suffix, error, large, accessory, style, onFocus, onBlur, multiline, ...rest },
  ref,
) {
  const { colors, radius, spacing, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <View style={{ gap: spacing.xs }}>
      {label ? (
        <ThemedText variant="label" color="textMuted">
          {label}
        </ThemedText>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          borderWidth: 2,
          borderColor,
          borderRadius: radius.md,
          backgroundColor: colors.surface,
          paddingHorizontal: spacing.md,
        }}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.primary}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            large ? typography.title : typography.body,
            {
              flex: 1,
              color: colors.text,
              paddingVertical: large ? spacing.sm : spacing.sm + 2,
              minHeight: multiline ? 96 : undefined,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            style,
          ]}
          {...rest}
        />
        {suffix ? (
          <ThemedText variant={large ? 'heading' : 'body'} color="textMuted" style={{ marginLeft: spacing.xs }}>
            {suffix}
          </ThemedText>
        ) : null}
        {accessory}
      </View>
      {error ? (
        <ThemedText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
});
