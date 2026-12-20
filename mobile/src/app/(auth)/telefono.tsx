import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageCircle } from 'lucide-react-native';
import { e164, sendPhoneCode } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { Button, Callout, Field, Text } from '@/ui/kit';
import { gutter, space, useTheme } from '@/theme';
import { enterUp, fadeIn, fadeOut } from '@/theme/motion';

/** Returning client on a new phone: number → 6-digit code on WhatsApp. */
export default function Telefono() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [prefix, setPrefix] = useState('+39');
  const [number, setNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ text: string; unknown: boolean } | null>(null);

  const digits = number.replace(/\D/g, '');
  const valid = /^\+\d{1,4}$/.test(prefix) && digits.length >= 6 && digits.length <= 15;

  async function submit() {
    if (!valid) return;
    setLoading(true);
    setError(null);
    const phone = e164(prefix, digits);
    try {
      await sendPhoneCode(phone, 'whatsapp');
      router.push({ pathname: '/codice', params: { phone } });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('Qualcosa non ha funzionato. Riprova.', 500);
      setError({ text: err.message, unknown: err.code === 'unknown_number' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: insets.bottom + space[6], gap: space[6] }}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View entering={enterUp(0)} style={{ gap: space[2] }}>
        <Text variant="headline" accessibilityRole="header">Il tuo numero</Text>
        <Text variant="body" tone="secondary">Lo stesso che hai lasciato al salone. Ti mandiamo un codice su WhatsApp.</Text>
      </Animated.View>

      <Animated.View entering={enterUp(1)} style={{ flexDirection: 'row', gap: space[2] }}>
        <View style={{ width: 92 }}>
          <Field
            label="Prefisso"
            value={prefix}
            onChangeText={(v) => setPrefix(v.startsWith('+') ? v : `+${v.replace(/\D/g, '')}`)}
            keyboardType="phone-pad"
            maxLength={5}
            accessibilityLabel="Prefisso internazionale"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Numero di cellulare"
            value={number}
            onChangeText={(v) => setNumber(v.replace(/[^\d ]/g, ''))}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            placeholder="333 123 4567"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </View>
      </Animated.View>

      {/* The action sits right under the field, so the keyboard never covers it. */}
      <Animated.View entering={enterUp(2)} style={{ gap: space[3] }}>
        <Button variant="primary" size="lg" icon={MessageCircle} title="Ricevi il codice su WhatsApp" disabled={!valid} loading={loading} onPress={submit} />
        {error && (
          <Animated.View entering={fadeIn()} exiting={fadeOut}>
            <Callout tone={error.unknown ? 'info' : 'danger'}>{error.text}</Callout>
          </Animated.View>
        )}
        {error?.unknown && <Button variant="ghost" title="Ho un codice del salone" onPress={() => router.replace('/scan')} />}
      </Animated.View>
    </ScrollView>
  );
}
