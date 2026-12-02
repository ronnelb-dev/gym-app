import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';
import 'react-native-reanimated';

import { getDatabase } from '@/lib/database';
import { configureNotificationChannels } from '@/lib/restTimer';
import { theme } from '@/constants/theme';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  anchor: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [loaded, error] = useFonts({
    SpaceMono: require('../../assets/fonts/SpaceMono-Regular.ttf'),
  });

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    Promise.all([getDatabase(), configureNotificationChannels()]).then(() => setReady(true));
  }, []);

  useEffect(() => {
    if (loaded && ready) {
      SplashScreen.hideAsync();
    }
  }, [loaded, ready]);

  if (!loaded || !ready) {
    return null;
  }

  return <RootLayoutNav />;
}

function RootLayoutNav() {
  return (
    <ThemeProvider value={DarkTheme}>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="workout/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="exercise/[slug]" options={{ title: 'Exercise guide', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="exercise/custom" options={{ title: 'Custom exercise', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="exercise/select" options={{ title: 'Add exercise', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="routine/new" options={{ title: 'New routine', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="workout/summary" options={{ title: 'Workout complete', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="food/search" options={{ title: 'Add food', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="food/log" options={{ title: 'Food entry', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="food/custom" options={{ title: 'Custom food', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="food/tdee" options={{ title: 'TDEE & goals', headerTintColor: theme.text, headerStyle: { backgroundColor: theme.background }, contentStyle: { backgroundColor: theme.background } }} />
      </Stack>
    </ThemeProvider>
  );
}
