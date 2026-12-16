import { Stack } from 'expo-router';

export default function FoodLayout() {
  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: 'Back' }}>
      <Stack.Screen name="search" options={{ title: 'Search food' }} />
      <Stack.Screen name="[key]" options={{ title: 'Serving' }} />
    </Stack>
  );
}
