import { Stack } from 'expo-router';
import { useTheme } from '@/theme';
import { features } from '@/lib/features';

export default function AuthLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerTitle: '',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      {/* Phone + WhatsApp code: built, off until Twilio is set up (lib/features.ts). */}
      <Stack.Protected guard={features.phoneLogin}>
        <Stack.Screen name="telefono" options={{ headerShown: true }} />
        <Stack.Screen name="codice" options={{ headerShown: true }} />
      </Stack.Protected>
    </Stack>
  );
}
