import type { ComponentType, ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, type LucideProps } from 'lucide-react-native';
import { ParallaxPhoto } from './media';
import { usePhotoStatusBar } from './useLightStatusBar';
import { Text } from './kit';
import { gutter, radius, space, useTheme } from '@/theme';
import { enterUp, fadeIn } from '@/theme/motion';

/**
 * Item page: the photo runs edge to edge under the status bar, a round back
 * button floats on it, and the content sheet overlaps its bottom edge.
 * Without a photo the page starts with a plain header, never an empty frame.
 */
export function DetailPage({ image, alt, children, footer }: { image: string | null; alt?: string; children: ReactNode; footer?: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const heroH = Math.min(width, 440);
  const scrollY = useSharedValue(0);
  const statusBackdrop = usePhotoStatusBar(!!image, scrollY, heroH - insets.top);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: space[8] }}>
        {image ? (
          <ParallaxPhoto uri={image} height={heroH} scrollY={scrollY} alt={alt} />
        ) : (
          <View style={{ height: insets.top + 56 }} />
        )}
        <Animated.View
          entering={enterUp(0, 60)}
          style={{
            marginTop: image ? -space[6] : 0,
            backgroundColor: colors.bg,
            borderTopLeftRadius: image ? radius['2xl'] : 0,
            borderTopRightRadius: image ? radius['2xl'] : 0,
            paddingTop: space[6],
            paddingHorizontal: gutter,
            gap: space[6],
          }}
        >
          {children}
        </Animated.View>
      </Animated.ScrollView>
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.bg }, statusBackdrop]}
      />
      <Animated.View entering={fadeIn(150)} style={{ position: 'absolute', top: insets.top + space[2], left: gutter - 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Indietro"
        hitSlop={8}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surfaceRaised,
          borderWidth: 1,
          borderColor: colors.line,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        })}
      >
        <ChevronLeft size={24} color={colors.text} />
      </Pressable>
      </Animated.View>
      {footer && (
        <View style={{ paddingHorizontal: gutter, paddingTop: space[3], paddingBottom: insets.bottom + space[3], backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line }}>
          {footer}
        </View>
      )}
    </View>
  );
}

/** A labelled figure with an icon tile: Durata 45 min, Prezzo 30 €. */
export function Fact({ icon: Icon, label, value }: { icon: ComponentType<LucideProps>; label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.hover, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={18} color={colors.textSecondary} strokeWidth={1.75} />
      </View>
      <View>
        <Text variant="caption" tone="muted">{label}</Text>
        <Text variant="bodyMedium" numeric>{value}</Text>
      </View>
    </View>
  );
}
