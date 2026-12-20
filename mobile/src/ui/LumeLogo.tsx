import { Text, View } from 'react-native';
import { Lightbulb } from 'lucide-react-native';
import { fonts, useTheme } from '@/theme';

const SIZES = { sm: { icon: 16, text: 18 }, md: { icon: 20, text: 22 }, lg: { icon: 28, text: 30 } } as const;

/** Same mark as the web LumeLogo: indigo bulb, "Lume" with an indigo full stop. */
export function LumeLogo({ size = 'md' }: { size?: keyof typeof SIZES }) {
  const { colors } = useTheme();
  const s = SIZES[size];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel="Lume">
      <Lightbulb size={s.icon} color={colors.accent} strokeWidth={2.25} />
      <Text style={{ fontFamily: fonts.semibold, fontSize: s.text, letterSpacing: -0.5, color: colors.text }}>
        Lume<Text style={{ color: colors.accent }}>.</Text>
      </Text>
    </View>
  );
}
