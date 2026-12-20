import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sendPhoneCode, verifyPhoneCode } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { phone as formatPhone } from '@/lib/format';
import { Button, Callout, Text } from '@/ui/kit';
import { OtpInput, type OtpState } from '@/ui/OtpInput';
import { gutter, space, useTheme } from '@/theme';
import { enterUp, fadeIn, fadeOut } from '@/theme/motion';

const LENGTH = 6;
const RESEND_AFTER = 30;

export default function Codice() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [state, setState] = useState<OtpState>('idle');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function verify(value: string) {
    setLoading(true);
    setError(null);
    try {
      await verifyPhoneCode(phone, value);
      setState('success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // The auth guard swaps to the signed-in app on its own.
    } catch (e) {
      setState('error');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(e instanceof ApiError ? e.message : 'Codice errato. Riprova.');
      // Red and shaking for a moment, then the boxes empty for the next try. The message stays.
      setTimeout(() => {
        setCode('');
        setState('idle');
      }, 1100);
    } finally {
      setLoading(false);
    }
  }

  function change(v: string) {
    if (state === 'error') return;
    if (error && v) setError(null);
    setCode(v);
    if (v.length === LENGTH) verify(v);
  }

  async function resend(channel: 'whatsapp' | 'sms') {
    setError(null);
    setState('idle');
    setCode('');
    try {
      await sendPhoneCode(phone, channel);
      setNotice(channel === 'sms' ? 'Ti abbiamo mandato il codice per SMS.' : 'Ti abbiamo mandato un nuovo codice su WhatsApp.');
      setWait(RESEND_AFTER);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Non siamo riusciti a inviare il codice.');
    }
  }

  const pretty = formatPhone(phone?.slice(0, 3), phone?.slice(3));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: insets.bottom + space[6], gap: space[6] }}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View entering={enterUp(0)} style={{ gap: space[2] }}>
        <Text variant="headline" accessibilityRole="header">Inserisci il codice</Text>
        <Text variant="body" tone="secondary">
          L&apos;abbiamo mandato su WhatsApp al numero <Text variant="bodyMedium" numeric>{pretty}</Text>.
        </Text>
      </Animated.View>

      <Animated.View entering={enterUp(1)}>
        <OtpInput value={code} onChange={change} length={LENGTH} state={state} disabled={loading || state === 'success'} />
      </Animated.View>

      {error && (
        <Animated.View entering={fadeIn()} exiting={fadeOut}>
          <Callout tone="danger">{error}</Callout>
        </Animated.View>
      )}
      {!error && notice && (
        <Animated.View entering={fadeIn()} exiting={fadeOut}>
          <Callout tone="info">{notice}</Callout>
        </Animated.View>
      )}

      {/* Right under the boxes, so the keyboard never covers it. The code also submits itself at six digits. */}
      <Animated.View entering={enterUp(2)} style={{ gap: space[2] }}>
        <Button variant="primary" size="lg" title="Entra" loading={loading} disabled={code.length !== LENGTH || state === 'success'} onPress={() => verify(code)} />
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button variant="ghost" style={{ flex: 1 }} title={wait > 0 ? `Invia di nuovo (${wait})` : 'Invia di nuovo'} disabled={wait > 0} onPress={() => resend('whatsapp')} />
          <Button variant="ghost" style={{ flex: 1 }} title="Mandalo per SMS" disabled={wait > 0} onPress={() => resend('sms')} />
        </View>
      </Animated.View>
    </ScrollView>
  );
}
