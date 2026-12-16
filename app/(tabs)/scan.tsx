import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/lib/useTheme';

export default function ScanScreen() {
  const { colors, spacing } = useTheme();

  return (
    <Screen title="Scan" subtitle="Log food with a photo or barcode.">
      <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
        <View
          style={{
            width: 88,
            height: 88,
            borderRadius: 44,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: spacing.xs,
          }}>
          <Ionicons name="camera" size={40} color={colors.primary} />
        </View>
        <ThemedText variant="heading">Coming soon: snap your meal</ThemedText>
        <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
          Point your camera at a plate or barcode and NutriSnap will estimate the nutrition for you.
        </ThemedText>
        <Button title="Open camera" icon="camera-outline" disabled style={{ alignSelf: 'stretch', marginTop: spacing.xs }} />
      </Card>
    </Screen>
  );
}
