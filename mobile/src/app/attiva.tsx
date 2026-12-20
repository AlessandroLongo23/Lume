import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { signInWithInvite, signOut, tokenFromScan, useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { Button, Callout, Text } from '@/ui/kit';
import { gutter, radius, space, useTheme } from '@/theme';

/**
 * lume://attiva?t=… — the invite link the salon sent on WhatsApp, or the web
 * page's "Apri nell'app". Claims the code and signs in. If someone else is
 * signed in on this phone, the new invite replaces that session.
 */
export default function Attiva() {
  const { t } = useLocalSearchParams<{ t?: string }>();
  const { session } = useAuth();
  const { colors } = useTheme();
  const token = t ? tokenFromScan(`?t=${t}`) : null;
  const [failure, setFailure] = useState<string | null>(null);
  const error = token ? failure : 'Il link non è valido. Chiedi al salone di mandartene uno nuovo.';

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        if (session) await signOut();
        await signInWithInvite(token);
        router.dismissAll();
        router.replace('/');
      } catch (e) {
        setFailure(e instanceof ApiError ? e.message : 'Qualcosa non ha funzionato. Riprova.');
      }
    })();
    // Run once per link.
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: gutter }}>
      <View style={{ backgroundColor: colors.surfaceRaised, borderRadius: radius.xl, padding: space[6], gap: space[4] }}>
        {error ? (
          <>
            <Text variant="title">Non riusciamo a farti entrare</Text>
            <Callout tone="danger">{error}</Callout>
            <Button title="Chiudi" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          </>
        ) : (
          <View style={{ alignItems: 'center', gap: space[3], paddingVertical: space[4] }}>
            <ActivityIndicator color={colors.textMuted} />
            <Text variant="bodyMedium">Ti stiamo facendo entrare…</Text>
          </View>
        )}
      </View>
    </View>
  );
}
