import { View, type TextStyle } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { type, useTheme } from '@/theme';
import { ease, motion } from '@/theme/motion';

/**
 * A headline that rises in word by word, after React Bits' SplitText: each
 * word fades up 10px over 400ms (the `enter` token, for staged entrances
 * outside the admin app), 60ms after the previous one. "\n" starts a new
 * line. Screen readers get the whole sentence at once.
 */
export function RevealText({ text, variant = 'display', delay = 0, style }: { text: string; variant?: keyof typeof type; delay?: number; style?: TextStyle }) {
  const { colors } = useTheme();
  let n = 0;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={text.replace(/\n/g, ' ')}>
      {text.split('\n').map((line, li) => (
        <View key={li} style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {line.split(' ').map((word, wi) => {
            const i = n++;
            return (
              <Animated.Text
                key={wi}
                importantForAccessibility="no"
                entering={FadeInDown.duration(motion.enter)
                  .delay(delay + i * 60)
                  .easing(ease.out)
                  .withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] })
                  .reduceMotion(ReduceMotion.System)}
                style={[type[variant], { color: colors.text, includeFontPadding: false }, style]}
              >
                {word}
                {wi < line.split(' ').length - 1 ? ' ' : ''}
              </Animated.Text>
            );
          })}
        </View>
      ))}
    </View>
  );
}
