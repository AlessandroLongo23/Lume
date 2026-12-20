import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { fonts, radius, space, useTheme } from '@/theme';
import { ease, motion } from '@/theme/motion';

export type OtpState = 'idle' | 'error' | 'success';

/**
 * Six boxes over one real input, after the OTP fields in React Bits and
 * shadcn's input-otp: paste and the iOS/Android "code from Messages"
 * autofill work because the input underneath is a normal one-time-code field.
 *
 * Motion (all honour Reduce Motion): a digit pops into its box (0.6 → 1,
 * 160ms ease-out), the box waiting for the next digit has an indigo ring and
 * a blinking caret, a wrong code shakes the row and turns every ring red,
 * a right code turns them green one after another.
 */
export function OtpInput({
  value,
  onChange,
  length = 6,
  state = 'idle',
  disabled,
  autoFocus = true,
}: {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  state?: OtpState;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const input = useRef<TextInputInstance>(null);
  const reduce = useReducedMotion();
  const shake = useSharedValue(0);

  // After a wrong code the field takes focus again so the next try is one tap away.
  useEffect(() => {
    if (state === 'error') input.current?.focus();
  }, [state]);

  useEffect(() => {
    if (state !== 'error' || reduce) return;
    const t = (v: number) => withTiming(v, { duration: 45 });
    shake.set(withSequence(t(-9), t(9), t(-7), t(7), t(-3), t(0)));
  }, [state, reduce, shake]);

  const row = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const active = Math.min(value.length, length - 1);

  return (
    <Pressable onPress={() => input.current?.focus()} accessibilityLabel={`Codice di ${length} cifre`} accessibilityHint="Tocca per scrivere il codice">
      <Animated.View style={[{ flexDirection: 'row', gap: space[2] }, row]}>
        {Array.from({ length }, (_, i) => (
          <Box
            key={i}
            index={i}
            char={value[i]}
            active={!disabled && state === 'idle' && i === active && value.length < length}
            state={state}
          />
        ))}
      </Animated.View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(v) => !disabled && onChange(v.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        autoFocus={autoFocus}
        maxLength={length}
        caretHidden
        selectionColor="transparent"
        underlineColorAndroid="transparent"
        style={[StyleSheet.absoluteFill, { color: 'transparent', opacity: Platform.OS === 'ios' ? 0.011 : 0 }]}
      />
    </Pressable>
  );
}

function Box({ index, char, active, state }: { index: number; char?: string; active: boolean; state: OtpState }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const ring = useSharedValue(0);
  const caret = useSharedValue(1);

  const ringColor = state === 'error' ? colors.dangerFg : state === 'success' ? colors.successFg : colors.ringFocus;
  const on = active || state !== 'idle';

  useEffect(() => {
    const delay = state === 'success' && !reduce ? index * motion.stagger : 0;
    ring.set(reduce ? (on ? 1 : 0) : withDelay(delay, withTiming(on ? 1 : 0, { duration: motion.fast, easing: ease.out })));
  }, [on, state, index, reduce, ring]);

  useEffect(() => {
    if (!active || char || reduce) {
      cancelAnimation(caret);
      caret.set(1);
      return;
    }
    caret.set(withRepeat(withSequence(withTiming(1, { duration: 0 }), withDelay(530, withTiming(0, { duration: 0 })), withDelay(530, withTiming(1, { duration: 0 }))), -1));
  }, [active, char, reduce, caret]);

  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value }));
  const caretStyle = useAnimatedStyle(() => ({ opacity: caret.value }));

  return (
    <View
      style={{
        flex: 1,
        aspectRatio: 0.82,
        maxHeight: 64,
        borderRadius: radius.lg,
        backgroundColor: colors.controlBg,
        borderWidth: 1,
        borderColor: colors.edge,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {char ? (
        <Animated.View key={char + index} entering={reduce ? undefined : digitIn}>
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 26,
              lineHeight: 32,
              color: state === 'error' ? colors.dangerFg : colors.text,
              fontVariant: ['tabular-nums'],
              textAlign: 'center',
              includeFontPadding: false,
            }}
          >
            {char}
          </Text>
        </Animated.View>
      ) : active ? (
        <Animated.View style={[{ width: 2, height: 26, borderRadius: 1, backgroundColor: colors.ringFocus }, caretStyle]} />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: radius.lg, borderWidth: 2, borderColor: ringColor }, ringStyle]}
      />
    </View>
  );
}

const digitEase = ease.out;
function digitIn() {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.6 }, { translateY: 4 }] },
    animations: {
      opacity: withTiming(1, { duration: 160, easing: digitEase }),
      transform: [{ scale: withTiming(1, { duration: 160, easing: digitEase }) }, { translateY: withTiming(0, { duration: 160, easing: digitEase }) }],
    },
  };
}
