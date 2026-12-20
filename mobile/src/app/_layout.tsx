import { useEffect } from 'react';
import { Stack, SplashScreen } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { AuthProvider, useAuth } from '@/lib/auth';
import { DataProvider } from '@/lib/data';
import { ThemeProvider, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold });
  return (
    <SafeAreaProvider>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
      <ThemeProvider>
        <AuthProvider>
          <DataProvider>{fontsLoaded ? <Navigator /> : null}</DataProvider>
        </AuthProvider>
      </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

function Navigator() {
  const { session, loading } = useAuth();
  const { colors, dark } = useTheme();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: 'Geist_500Medium', fontSize: 17 },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="appuntamento/[id]" />
          <Stack.Screen name="servizio/[id]" />
          <Stack.Screen name="prodotto/[id]" />
          <Stack.Screen name="prenota" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        {/* Invite links (lume://attiva?t=…) work signed in or not. */}
        <Stack.Screen name="attiva" options={{ presentation: 'transparentModal', animation: 'fade' }} />
      </Stack>
    </>
  );
}
