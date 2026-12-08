import { Bangers_400Regular, useFonts as useBangers } from '@expo-google-fonts/bangers';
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
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from '../components/ErrorBoundary';
import { StoreProvider } from '../state/StoreContext';
import { ThemeProvider, useTheme } from '../theme';

void SplashScreen.preventAutoHideAsync();

function RootLayoutContent({ fontsReady }: { fontsReady: boolean }) {
  const { theme, mode, loaded: themeLoaded } = useTheme();
  const appReady = fontsReady && themeLoaded;

  useEffect(() => {
    if (appReady) {
      void SplashScreen.hideAsync();
    }
  }, [appReady]);

  if (!appReady) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <ErrorBoundary>
        <StoreProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg },
            }}
          >
            <Stack.Screen name="bill" options={{ presentation: 'fullScreenModal' }} />
          </Stack>
        </StoreProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default function RootLayout() {
  const [groteskLoaded, groteskError] = useSpaceGrotesk({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  const [monoLoaded, monoError] = useSpaceMono({
    SpaceMono_400Regular,
    SpaceMono_700Bold,
  });
  const [bangersLoaded, bangersError] = useBangers({
    Bangers_400Regular,
  });

  const fontsReady =
    (groteskLoaded || Boolean(groteskError)) &&
    (monoLoaded || Boolean(monoError)) &&
    (bangersLoaded || Boolean(bangersError));

  return (
    <ThemeProvider>
      <RootLayoutContent fontsReady={fontsReady} />
    </ThemeProvider>
  );
}
