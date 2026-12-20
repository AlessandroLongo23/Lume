import { Pressable } from 'react-native';
import { Stack, router } from 'expo-router';
import { X } from 'lucide-react-native';
import { fonts, useTheme } from '@/theme';

/** Booking is a modal: the guided steps in one screen (index), then fatto. */
export default function PrenotaLayout() {
  const { colors } = useTheme();
  const close = () => (
    <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" hitSlop={10} onPress={() => router.dismissAll()} style={{ padding: 4 }}>
      <X size={22} color={colors.text} />
    </Pressable>
  );
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerTintColor: colors.text,
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.medium, fontSize: 17 },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
        headerRight: close,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Prenota' }} />
      <Stack.Screen name="fatto" options={{ headerShown: false, gestureEnabled: false }} />
    </Stack>
  );
}
