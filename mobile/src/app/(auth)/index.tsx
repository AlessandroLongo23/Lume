import { View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarCheck, Clock3, ScanLine, ShoppingBag } from 'lucide-react-native';
import { Button, IconTile, Text } from '@/ui/kit';
import { LumeLogo } from '@/ui/LumeLogo';
import { RevealText } from '@/ui/RevealText';
import { gutter, space, useTheme } from '@/theme';
import { enterUp, fadeIn } from '@/theme/motion';
import { features } from '@/lib/features';

/**
 * First screen. The way in is the salon's code: the QR at the desk, or the
 * link the salon sends on WhatsApp, which opens the app directly. Signing in
 * with the phone number is behind features.phoneLogin. No email anywhere.
 * The page builds itself in once: logo, headline word by word, then the rest.
 */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const after = 5 * 60 + 200; // when the headline has finished rising
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + space[4], paddingBottom: insets.bottom + space[4], paddingHorizontal: gutter }}>
      <Animated.View entering={fadeIn()}>
        <LumeLogo />
      </Animated.View>

      <View style={{ flex: 1, justifyContent: 'center', gap: space[8] }}>
        <View style={{ gap: space[3] }}>
          <RevealText text={'Il tuo salone,\na portata di mano.'} delay={120} />
          <Animated.View entering={enterUp(0, after)}>
            <Text variant="body" tone="secondary">Appuntamenti, storico delle visite e listino del tuo salone. Prenoti in pochi tocchi.</Text>
          </Animated.View>
        </View>
        <View style={{ gap: space[4] }}>
          {[
            { icon: CalendarCheck, text: 'Vedi i prossimi appuntamenti e quelli passati' },
            { icon: Clock3, text: 'Prenota quando vuoi, anche a salone chiuso' },
            { icon: ShoppingBag, text: 'Sfoglia servizi e prodotti con i prezzi' },
          ].map((f, i) => (
            <Animated.View key={f.text} entering={enterUp(i + 1, after)} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <IconTile icon={f.icon} size={40} />
              <Text variant="body" style={{ flex: 1 }}>{f.text}</Text>
            </Animated.View>
          ))}
        </View>
      </View>

      <Animated.View entering={enterUp(4, after)} style={{ gap: space[3] }}>
        <Button variant="primary" size="lg" icon={ScanLine} title="Ho un codice del salone" onPress={() => router.push('/scan')} />
        {features.phoneLogin && <Button variant="secondary" size="lg" title="Entra con il numero di telefono" onPress={() => router.push('/telefono')} />}
        <Text variant="bodySm" tone="muted" style={{ textAlign: 'center', marginTop: space[1] }}>
          {features.phoneLogin
            ? 'Il codice te lo mostra il salone alla cassa. Niente email, niente password.'
            : 'Il codice te lo dà il salone: alla cassa o con un messaggio su WhatsApp. Niente email, niente password.'}
        </Text>
      </Animated.View>
    </View>
  );
}
