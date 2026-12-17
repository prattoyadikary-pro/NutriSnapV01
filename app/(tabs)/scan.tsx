import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Linking, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ScanLoading } from '@/components/scan/ScanLoading';
import { ScanResult } from '@/components/scan/ScanResult';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/lib/auth';
import { useFoodLog } from '@/lib/foodLog';
import type { MealAnalysis, MealItem, MealType } from '@/lib/meals';
import { onPhotoTaken, type TakenPhoto } from '@/lib/photoHandoff';
import { analyzeMealPhoto, deleteMealPhoto, preparePhoto, ScanError, uploadMealPhoto } from '@/lib/scan';
import { useI18n, type StringKey } from '@/lib/i18n';
import { useTheme } from '@/lib/useTheme';

type State =
  | { kind: 'idle' }
  | { kind: 'analyzing'; uri: string }
  | { kind: 'result'; uri: string; analysis: MealAnalysis; photoPath: string }
  | { kind: 'error'; uri?: string; message: string; permission?: boolean; limit?: boolean };

export default function ScanScreen() {
  const { spacing } = useTheme();
  const { t } = useI18n();
  const { session } = useAuth();
  const { addMeal } = useFoodLog();
  const toast = useToast();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const userId = session?.user.id;
  // The latest analyse function, for the camera-screen listener.
  const analyseRef = useRef<(photo: TakenPhoto) => void>(() => {});

  async function analyse(photo: TakenPhoto) {
    if (!userId) {
      setState({ kind: 'error', message: 'Please log in again to scan meals.' });
      return;
    }
    setState({ kind: 'analyzing', uri: photo.uri });
    let photoPath: string | null = null;
    try {
      const base64 = await preparePhoto(photo.uri, photo.width, photo.height);
      photoPath = await uploadMealPhoto(base64, userId);
      const analysis = await analyzeMealPhoto(photoPath);
      setState({ kind: 'result', uri: photo.uri, analysis, photoPath });
    } catch (e) {
      // No result, so don't keep the photo.
      if (photoPath) deleteMealPhoto(photoPath);
      setState({
        kind: 'error',
        uri: photo.uri,
        limit: e instanceof ScanError && e.kind === 'limit',
        message: e instanceof ScanError ? e.message : "Sorry, we couldn't analyse that photo. Please try again.",
      });
    }
  }
  useEffect(() => {
    analyseRef.current = analyse;
  });

  useEffect(() => onPhotoTaken((photo) => analyseRef.current(photo)), []);

  async function chooseFromGallery() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setState({
        kind: 'error',
        permission: true,
        message: 'NutriSnap needs access to your photos to scan a saved picture. You can turn it on in Settings.',
      });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const asset = result.canceled ? null : result.assets?.[0];
    if (asset) analyse({ uri: asset.uri, width: asset.width, height: asset.height });
  }

  async function save(items: MealItem[], mealType: MealType, photoPath: string) {
    await addMeal({ items, mealType, source: 'scan', photoPath });
    toast.show(t('plan.added'));
    setState({ kind: 'idle' });
    router.navigate('/');
  }

  function discard(photoPath: string) {
    deleteMealPhoto(photoPath);
    setState({ kind: 'idle' });
  }

  if (state.kind === 'result') {
    return (
      <ScanResult
        uri={state.uri}
        analysis={state.analysis}
        onSave={(items, mealType) => save(items, mealType, state.photoPath)}
        onRetake={() => discard(state.photoPath)}
      />
    );
  }

  return (
    <Screen title={t('scan.title')} subtitle={t('scan.subtitle')}>
      {state.kind === 'idle' ? (
        <Start onCamera={() => router.push('/scan-camera')} onGallery={chooseFromGallery} />
      ) : null}

      {state.kind === 'analyzing' ? <ScanLoading uri={state.uri} /> : null}

      {state.kind === 'error' ? (
        <Card style={{ alignItems: 'center', gap: spacing.md }}>
          {state.uri ? (
            <Image
              source={{ uri: state.uri }}
              accessibilityLabel={t('scan.yourPhoto')}
              style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 14 }}
              contentFit="cover"
              transition={200}
            />
          ) : null}
          {state.limit ? <ThemedText variant="subheading">{t('scan.limitTitle')}</ThemedText> : null}
          <ThemedText style={{ textAlign: 'center' }}>{state.message}</ThemedText>
          {state.permission ? (
            <Button title={t('scan.openSettings')} variant="secondary" onPress={() => Linking.openSettings()} />
          ) : null}
          <Button
            title={state.limit ? t('common.ok') : t('common.tryAgain')}
            variant={state.limit ? 'secondary' : 'primary'}
            onPress={() => setState({ kind: 'idle' })}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

const TIPS: { icon: keyof typeof Ionicons.glyphMap; title: StringKey; text: StringKey }[] = [
  { icon: 'sunny-outline', title: 'scan.tipLight', text: 'scan.tipLightText' },
  { icon: 'scan-outline', title: 'scan.tipPlate', text: 'scan.tipPlateText' },
  { icon: 'arrow-down-circle-outline', title: 'scan.tipAbove', text: 'scan.tipAboveText' },
];

function Start({ onCamera, onGallery }: { onCamera: () => void; onGallery: () => void }) {
  const { colors, spacing } = useTheme();
  const { t } = useI18n();
  return (
    <>
      <Card index={1} style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm }}>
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
        <ThemedText variant="heading">{t('scan.snap')}</ThemedText>
        <ThemedText color="textMuted" style={{ textAlign: 'center' }}>
          {t('scan.intro')}
        </ThemedText>
        <Button
          title={t('scan.takePhoto')}
          icon="camera"
          onPress={onCamera}
          style={{ alignSelf: 'stretch', marginTop: spacing.xs, paddingVertical: spacing.md }}
        />
        <Button title={t('scan.gallery')} icon="images-outline" variant="secondary" onPress={onGallery} style={{ alignSelf: 'stretch' }} />
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="subheading">{t('scan.tipsTitle')}</ThemedText>
        {TIPS.map((tip) => (
          <View key={tip.title} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
            <Ionicons name={tip.icon} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <ThemedText variant="bodyStrong">{t(tip.title)}</ThemedText>
              <ThemedText variant="caption" color="textMuted">
                {t(tip.text)}
              </ThemedText>
            </View>
          </View>
        ))}
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.xs, paddingHorizontal: spacing.xs }}>
        <Ionicons name="information-circle-outline" size={16} color={colors.textSubtle} style={{ marginTop: 2 }} />
        <ThemedText variant="caption" color="textSubtle" style={{ flex: 1 }}>
          {t('scan.privacy')}
        </ThemedText>
      </View>
    </>
  );
}
