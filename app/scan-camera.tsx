import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { deliverPhoto } from '@/lib/photoHandoff';
import { useTheme } from '@/lib/useTheme';

/** Full-screen camera for meal photos, with a plate guide. Opened from the Scan tab. */
export default function ScanCameraScreen() {
  const { colors, spacing } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  async function capture() {
    if (!camera.current || !ready || busy) return;
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        deliverPhoto({ uri: photo.uri, width: photo.width, height: photo.height });
        router.back();
        return;
      }
    } catch (e) {
      console.warn('Taking photo failed', e);
    }
    setBusy(false);
  }

  // Still checking the permission.
  if (!permission) return <View style={{ flex: 1, backgroundColor: colors.background }} />;

  // Explain why we need the camera before the system prompt (and after a "Don't allow").
  if (!permission.granted) {
    const blocked = !permission.canAskAgain;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flex: 1, padding: spacing.lg, justifyContent: 'center', alignItems: 'center', gap: spacing.md }}>
          <View
            style={{
              width: 96,
              height: 96,
              borderRadius: 48,
              backgroundColor: colors.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name="camera" size={44} color={colors.primary} />
          </View>
          <ThemedText variant="heading" style={{ textAlign: 'center' }}>
            Allow camera access
          </ThemedText>
          <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
            NutriSnap uses your camera only to photograph meals you want to log. Each photo is saved privately to
            your account and analysed to estimate the foods, calories and nutrients.
          </ThemedText>
          {blocked ? (
            <>
              <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
                Camera access is turned off for NutriSnap. You can turn it on in Settings.
              </ThemedText>
              <Button title="Open Settings" icon="settings-outline" onPress={() => Linking.openSettings()} style={{ alignSelf: 'stretch' }} />
            </>
          ) : (
            <Button title="Allow camera" icon="camera-outline" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
          )}
          <Button title="Not now" variant="secondary" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} />

      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close camera"
            hitSlop={12}
            onPress={() => router.back()}
            style={styles.roundButton}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>

        {/* Plate guide */}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
          <View style={styles.guide} />
          <View style={styles.hint}>
            <ThemedText variant="bodyStrong" style={{ color: '#fff', textAlign: 'center' }}>
              Shoot from above with the whole plate inside the circle
            </ThemedText>
          </View>
        </View>

        <View style={{ alignItems: 'center', paddingBottom: spacing.xl }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            disabled={!ready || busy}
            onPress={capture}
            style={({ pressed }) => [styles.shutter, { opacity: !ready || busy ? 0.5 : pressed ? 0.8 : 1 }]}>
            {busy ? <ActivityIndicator color="#000" /> : <View style={styles.shutterInner} />}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

// The camera screen is always dark, whatever the app theme, so these colours are fixed.
const styles = StyleSheet.create({
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guide: {
    width: '82%',
    aspectRatio: 1,
    borderRadius: 999,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.85)',
  },
  hint: {
    marginTop: 16,
    marginHorizontal: 32,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  shutter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff' },
});
