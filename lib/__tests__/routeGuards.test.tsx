/**
 * A fresh install has no profile, so the app tabs (which hold the start route "/") are blocked.
 * Each guard must say where to go instead, or the router opens the first open screen: the privacy page.
 */
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

function layout(onboarded: boolean, signedIn: boolean) {
  return function Layout() {
    return (
      <Stack>
        <Stack.Protected guard={onboarded && signedIn} redirectTo={{ name: onboarded ? '(auth)' : 'onboarding' }}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={onboarded && !signedIn} redirectTo={{ name: onboarded ? '(tabs)' : 'onboarding' }}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded} redirectTo={{ name: signedIn ? '(tabs)' : '(auth)' }}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Screen name="privacy" />
      </Stack>
    );
  };
}

const screens = (onboarded: boolean, signedIn: boolean) => ({
  _layout: layout(onboarded, signedIn),
  '(tabs)/_layout': () => <Stack />,
  '(tabs)/index': () => <Text>today</Text>,
  '(auth)/_layout': () => <Stack />,
  '(auth)/sign-in': () => <Text>login</Text>,
  onboarding: () => <Text>onboarding</Text>,
  privacy: () => <Text>privacy</Text>,
});

test.each([
  [false, false, 'onboarding'],
  [true, false, 'login'],
  [true, true, 'today'],
])('onboarded=%s signedIn=%s opens %s', async (onboarded, signedIn, expected) => {
  const view = await renderRouter(screens(onboarded, signedIn), { initialUrl: '/' });
  expect(view.getByText(expected)).toBeTruthy();
  expect(view.queryByText('privacy')).toBeNull();
});
