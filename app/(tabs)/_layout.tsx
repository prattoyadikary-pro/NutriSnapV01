import { Tabs } from 'expo-router/js-tabs';

import { AnimatedTabBar } from '@/components/ui/AnimatedTabBar';
import { useI18n } from '@/lib/i18n';

export default function TabLayout() {
  const { t } = useI18n();

  return (
    <Tabs
      // Custom floating tab bar with a sliding highlight (components/ui/AnimatedTabBar.tsx).
      tabBar={(props) => <AnimatedTabBar {...props} />}
      screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: t('tab.today') }} />
      <Tabs.Screen name="scan" options={{ title: t('tab.scan') }} />
      <Tabs.Screen name="coach" options={{ title: t('tab.coach') }} />
      <Tabs.Screen name="plan" options={{ title: t('tab.plan') }} />
      <Tabs.Screen name="progress" options={{ title: t('tab.progress') }} />
    </Tabs>
  );
}
