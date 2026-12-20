import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, X } from 'lucide-react-native';
import { signInWithInvite, tokenFromScan } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { Button, Callout, EmptyState, Text } from '@/ui/kit';
import { gutter, radius, space, useTheme } from '@/theme';

/**
 * Reads the salon's QR code. The camera stays dark-framed in both themes:
 * this is the one screen where the picture, not the UI, is the content.
 */
export default function Scan() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [status, setStatus] = useState<'idle' | 'working' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);

  async function onScanned(data: string) {
    if (busy.current) return;
    const token = tokenFromScan(data);
    if (!token) {
      setMessage('Questo non è un codice Lume. Inquadra il codice che ti mostra il salone.');
      setStatus('error');
      return;
    }
    busy.current = true;
    setStatus('working');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      await signInWithInvite(token);
      // The auth guard swaps to the signed-in stack on its own.
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setMessage(e instanceof ApiError ? e.message : 'Qualcosa non ha funzionato. Riprova.');
      setStatus('error');
      setTimeout(() => (busy.current = false), 1500);
    }
  }

  const close = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Chiudi"
      onPress={() => router.back()}
      hitSlop={8}
      style={{ position: 'absolute', top: insets.top + space[2], right: gutter, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.scrim + '99' }}
    >
      <X size={22} color={colors.onScrim} />
    </Pressable>
  );

  if (!permission) return <View style={{ flex: 1, backgroundColor: colors.scrim }} />;

  if (!permission.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: gutter, paddingTop: insets.top }}>
        <EmptyState
          icon={Camera}
          title="Serve la fotocamera"
          body="La usiamo solo per leggere il codice QR che ti mostra il salone."
          action={
            permission.canAskAgain ? (
              <Button variant="primary" title="Consenti la fotocamera" onPress={requestPermission} />
            ) : (
              <Button variant="secondary" title="Apri le impostazioni" onPress={() => Linking.openSettings()} />
            )
          }
        />
        <Button variant="ghost" title="Annulla" onPress={() => router.back()} style={{ marginTop: space[4] }} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.scrim }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={status === 'working' ? undefined : ({ data }) => onScanned(data)}
      />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
        <View style={{ width: 248, height: 248, borderRadius: radius['2xl'], borderWidth: 3, borderColor: colors.onScrim, opacity: 0.9 }} />
      </View>
      <View style={{ position: 'absolute', left: gutter, right: gutter, bottom: insets.bottom + space[6], gap: space[3] }}>
        {status === 'error' && message ? (
          <Callout tone="danger">{message}</Callout>
        ) : (
          <View style={{ backgroundColor: colors.scrim + 'B3', borderRadius: radius.lg, padding: space[4] }}>
            <Text variant="bodyMedium" style={{ color: colors.onScrim, textAlign: 'center' }}>
              {status === 'working' ? 'Un attimo, ti facciamo entrare…' : 'Inquadra il codice QR che ti mostra il salone'}
            </Text>
          </View>
        )}
      </View>
      {close}
    </View>
  );
}
