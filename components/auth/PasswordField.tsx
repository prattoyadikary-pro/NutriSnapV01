import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, type TextInputProps } from 'react-native';

import { TextField } from '@/components/TextField';
import { useTheme } from '@/lib/useTheme';

type Props = TextInputProps & { label?: string; error?: string | null; isNew?: boolean };

/** Password input with a show/hide toggle. `isNew` hints password managers to suggest one. */
export function PasswordField({ isNew, ...rest }: Props) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      textContentType={isNew ? 'newPassword' : 'password'}
      accessory={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((v) => !v)}
          hitSlop={10}
          style={{ paddingLeft: 8 }}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
        </Pressable>
      }
      {...rest}
    />
  );
}
