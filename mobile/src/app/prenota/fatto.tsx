import { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Hourglass } from 'lucide-react-native';
import { dayLabel, time } from '@/lib/format';
import { Button, Text } from '@/ui/kit';
import { gutter, radius, space, useTheme } from '@/theme';
import { ease, enterUp, motion } from '@/theme/motion';

/**
 * The end of booking. Confirmed reads green; waiting for the salon reads
 * amber. The mark scales in without overshoot while a soft halo spreads
 * once behind it, then the text rises in.
 */
export default function Fatto() {
  const { status, start } = useLocalSearchParams<{ status: string; start: string }>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const pending = status === 'pending_approval';
  const mark = useSharedValue(reduce ? 1 : 0);
  const halo = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) return;
    mark.set(withDelay(80, withTiming(1, { duration: motion.enter, easing: ease.out })));
    halo.set(withDelay(160, withTiming(1, { duration: 700, easing: ease.out })));
  }, [reduce, mark, halo]);

  const markStyle = useAnimatedStyle(() => ({ opacity: mark.value, transform: [{ scale: 0.6 + mark.value * 0.4 }] }));
  const haloStyle = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - halo.value), transform: [{ scale: 1 + halo.value * 0.8 }] }));

  const Icon = pending ? Hourglass : Check;
  const tint = { bg: pending ? colors.warningBg : colors.successBg, line: pending ? colors.warningBorder : colors.successBorder, ink: pending ? colors.warningFg : colors.successFg };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: gutter, paddingBottom: insets.bottom + space[4] }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space[6] }}>
        <View style={{ width: 72, height: 72 }}>
          <Animated.View style={[{ position: 'absolute', inset: 0, borderRadius: radius.full, backgroundColor: tint.line }, haloStyle]} />
          <Animated.View
            style={[
              { width: 72, height: 72, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: tint.bg, borderWidth: 1, borderColor: tint.line },
              markStyle,
            ]}
          >
            <Icon size={32} color={tint.ink} strokeWidth={2} />
          </Animated.View>
        </View>
        <View style={{ gap: space[2] }}>
          <Animated.View entering={enterUp(0, 250)}>
            <Text variant="headline" accessibilityRole="header">{pending ? 'Richiesta inviata' : 'Prenotazione fatta'}</Text>
          </Animated.View>
          <Animated.View entering={enterUp(1, 250)}>
            <Text variant="title" tone="secondary" numeric>{start ? `${dayLabel(start)}, ${time(start)}` : ''}</Text>
          </Animated.View>
          <Animated.View entering={enterUp(2, 250)}>
            <Text variant="body" tone="secondary">
              {pending ? 'Il salone la conferma a breve: lo vedrai nei tuoi appuntamenti.' : 'Ti aspettiamo. La trovi nei tuoi appuntamenti.'}
            </Text>
          </Animated.View>
        </View>
      </View>
      <Animated.View entering={enterUp(3, 250)}>
        <Button
          variant="primary"
          size="lg"
          title="Fatto"
          onPress={() => {
            router.dismissAll();
            router.navigate('/appuntamenti');
          }}
        />
      </Animated.View>
    </View>
  );
}
