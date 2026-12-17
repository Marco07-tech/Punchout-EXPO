import {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
  useFonts as useSpaceGrotesk,
} from '@expo-google-fonts/space-grotesk';
import {
  SpaceMono_400Regular,
  SpaceMono_700Bold,
  useFonts as useSpaceMono,
} from '@expo-google-fonts/space-mono';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorBoundary } from '../components/ErrorBoundary';
import { ThemeRevealProvider } from '../components/PullCord';
import { TimedBanner } from '../components/TimedBanner';
import { registerBackgroundNotificationRefill } from '../notifications/backgroundSync';
import { StoreProvider, useStore } from '../state/StoreContext';
import { ThemeProvider, useTheme } from '../theme';

void SplashScreen.preventAutoHideAsync();

function GlobalBannerOverlay() {
  const insets = useSafeAreaInsets();
  const { pendingBanner, setPendingBanner } = useStore();

  useEffect(() => {
    if (!pendingBanner) return;
    const timer = setTimeout(() => {
      setPendingBanner(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [pendingBanner, setPendingBanner]);

  return (
    <TimedBanner
      message={pendingBanner}
      onDismiss={() => setPendingBanner(null)}
      topOffset={insets.top}
    />
  );
}

function RootLayoutContent({ fontsReady }: { fontsReady: boolean }) {
  const { theme, mode, loaded: themeLoaded } = useTheme();
  const appReady = fontsReady && themeLoaded;

  useEffect(() => {
    if (appReady) {
      void SplashScreen.hideAsync();
      void registerBackgroundNotificationRefill();
    }
  }, [appReady]);

  if (!appReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <ErrorBoundary>
          <StoreProvider>
            <ThemeRevealProvider>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: theme.bg },
                }}
              >
                <Stack.Screen name="bill" options={{ presentation: 'fullScreenModal' }} />
              </Stack>
              <GlobalBannerOverlay />
            </ThemeRevealProvider>
          </StoreProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default function RootLayout() {
  const [groteskLoaded, groteskError] = useSpaceGrotesk({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  const [monoLoaded, monoError] = useSpaceMono({
    SpaceMono_400Regular,
    SpaceMono_700Bold,
  });

  const fontsReady =
    (groteskLoaded || Boolean(groteskError)) &&
    (monoLoaded || Boolean(monoError));

  return (
    <ThemeProvider>
      <RootLayoutContent fontsReady={fontsReady} />
    </ThemeProvider>
  );
}
