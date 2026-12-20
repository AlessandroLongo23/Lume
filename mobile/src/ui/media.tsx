import { useState, type ComponentType, type ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolate, Extrapolation, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronRight, ImageOff, UserRound, type LucideProps } from 'lucide-react-native';
import type { CatalogProduct, CatalogService } from '@/lib/api';
import { duration as fmtDuration, money } from '@/lib/format';
import { Pressy, Text } from './kit';
import { mediaUrl } from '@/lib/supabase';
import { duration, fonts, gutter, radius, space, useTheme } from '@/theme';

/**
 * Photos in the client app. Salons fill these from the admin app and many
 * won't, so every image has a quiet fallback: the hover tone with a muted
 * icon, never a broken frame or a stock filler.
 */
export function Photo({
  uri,
  style,
  rounded = radius.lg,
  fallback: Fallback = ImageOff,
  monogram,
  alt = '',
}: {
  uri: string | null | undefined;
  style?: StyleProp<ViewStyle>;
  rounded?: number;
  fallback?: ComponentType<LucideProps>;
  /** Without a photo, show this word's initial large (a deliberate tile, not a missing image). */
  monogram?: string | null;
  alt?: string;
}) {
  const { colors } = useTheme();
  const [box, setBox] = useState(0);
  const initial = monogram?.trim().charAt(0).toUpperCase();
  const src = mediaUrl(uri);
  return (
    <View style={[{ borderRadius: rounded, overflow: 'hidden', backgroundColor: colors.hover, alignItems: 'center', justifyContent: 'center' }, style]}>
      {src ? (
        <Image source={src} alt={alt} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={duration.base} cachePolicy="memory-disk" />
      ) : initial ? (
        <View onLayout={(e) => setBox(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height))} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          {box > 0 && (
            <Text style={{ fontFamily: fonts.medium, fontSize: Math.round(box * 0.42), lineHeight: Math.round(box * 0.5), letterSpacing: -1, color: colors.textMuted }}>{initial}</Text>
          )}
        </View>
      ) : (
        <Fallback size={22} color={colors.textMuted} strokeWidth={1.5} />
      )}
    </View>
  );
}

/** Round portrait with initials when there is no photo. */
export function Avatar({ uri, name, size = 40, ring }: { uri?: string | null; name?: string | null; size?: number; ring?: boolean }) {
  const { colors } = useTheme();
  const initials = (name ?? '').split(' ').map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        padding: ring ? 2 : 0,
        borderWidth: ring ? 2 : 0,
        borderColor: colors.text,
      }}
    >
      <View style={{ flex: 1, borderRadius: size, overflow: 'hidden', backgroundColor: colors.active, alignItems: 'center', justifyContent: 'center' }}>
        {uri ? (
          <Image source={mediaUrl(uri)} alt={name ?? ''} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={duration.base} />
        ) : initials ? (
          <Text variant="label" style={{ fontSize: size * 0.36 }}>{initials}</Text>
        ) : (
          <UserRound size={size * 0.45} color={colors.textSecondary} />
        )}
      </View>
    </View>
  );
}

/** Bottom-up dark wash so white text reads on any photo. */
export function Scrim({ height = '60%' as const }: { height?: `${number}%` }) {
  const { colors } = useTheme();
  return (
    <LinearGradient
      pointerEvents="none"
      colors={['transparent', colors.scrim + '99', colors.scrim + 'D9']}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }}
    />
  );
}

/** Horizontal rail that bleeds to the screen edges and snaps card by card. */
export function Rail({ title, action, children, itemWidth }: { title?: string; action?: ReactNode; children: ReactNode; itemWidth: number }) {
  return (
    <View style={{ gap: space[3] }}>
      {(title || action) && (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          {!!title && <Text variant="subtitle">{title}</Text>}
          {action}
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={itemWidth + space[3]}
        snapToAlignment="start"
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={{ paddingHorizontal: gutter, gap: space[3] }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

/** Portrait card for a service: photo with the name on it, price and duration under. */
export function ServiceCard({ s, width, onPress, compact }: { s: CatalogService; width: number; onPress: () => void; compact?: boolean }) {
  const { colors } = useTheme();
  if (compact) {
    // For salons without service photos: a card that never looks like a missing image.
    return (
      <Pressy
        accessibilityRole="button"
        accessibilityLabel={`${s.name}, ${money(s.price)}`}
        onPress={onPress}
        style={{ width, minHeight: 148, padding: space[4], gap: space[3], borderRadius: radius.xl, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line }}
      >
        <Photo uri={s.image_url} monogram={s.name} rounded={radius.md} style={{ width: 40, height: 40 }} />
        <View style={{ flex: 1, gap: 2, justifyContent: 'flex-end' }}>
          {!!s.category && <Text variant="caption" tone="muted">{s.category}</Text>}
          <Text variant="bodyMedium" numberOfLines={2}>{s.name}</Text>
          <Text variant="bodySm" tone="secondary" numeric>{[fmtDuration(s.duration), money(s.price)].filter(Boolean).join(' · ')}</Text>
        </View>
      </Pressy>
    );
  }
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${money(s.price)}`}
      onPress={onPress}
      style={{ width, gap: space[2] }}
    >
      <View style={{ width, height: width * 1.25, borderRadius: radius.xl, overflow: 'hidden' }}>
        <Photo uri={s.image_url} monogram={s.name} rounded={radius.xl} style={{ position: 'absolute', inset: 0 }} />
        {!!s.image_url && <Scrim height="45%" />}
        <View style={{ position: 'absolute', left: space[3], right: space[3], bottom: space[3] }}>
          {!!s.image_url && (
            <Text variant="bodyMedium" style={{ color: colors.onScrim }} numberOfLines={2}>
              {s.name}
            </Text>
          )}
        </View>
      </View>
      {!s.image_url && <Text variant="bodyMedium" numberOfLines={2}>{s.name}</Text>}
      <Text variant="bodySm" tone="secondary" numeric>{[fmtDuration(s.duration), money(s.price)].filter(Boolean).join(' · ')}</Text>
    </Pressy>
  );
}

/** Square product card: photo, brand, name, price. */
export function ProductCard({ p, width, onPress }: { p: CatalogProduct; width: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityLabel={`${p.brand ?? ''} ${p.name}, ${money(p.price)}`}
      onPress={onPress}
      style={{ width, gap: space[2] }}
    >
      <View>
        <Photo uri={p.image_url} monogram={p.brand || p.name} rounded={radius.xl} style={{ width, height: width, borderWidth: 1, borderColor: colors.line }} />
        {!p.available && (
          <View style={{ position: 'absolute', top: space[2], left: space[2], paddingHorizontal: space[2], paddingVertical: 2, borderRadius: radius.sm, backgroundColor: colors.surfaceRaised }}>
            <Text variant="caption" tone="warning">Esaurito</Text>
          </View>
        )}
      </View>
      <View style={{ gap: 1 }}>
        {!!p.brand && <Text variant="caption" tone="muted" numberOfLines={1}>{p.brand}</Text>}
        <Text variant="bodyMedium" numberOfLines={2}>{p.name}</Text>
        <Text variant="bodySm" tone="secondary" numeric>{money(p.price)}</Text>
      </View>
    </Pressy>
  );
}

/** List row for a service: photo, category, name, duration and price. */
export function ServiceRow({ s, onPress, selected }: { s: CatalogService; onPress: () => void; selected?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${fmtDuration(s.duration)}, ${money(s.price)}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[4],
        padding: space[2],
        paddingRight: space[3],
        borderRadius: 18,
        backgroundColor: pressed || selected ? colors.active : 'transparent',
      })}
      accessibilityState={{ selected: !!selected }}
    >
      <Photo uri={s.image_url} monogram={s.name} style={{ width: 76, height: 76 }} rounded={14} />
      <View style={{ flex: 1, gap: 2 }}>
        {!!s.category && <Text variant="caption" tone="muted">{s.category}</Text>}
        <Text variant="bodyMedium" numberOfLines={1}>{s.name}</Text>
        <Text variant="bodySm" tone="secondary" numeric>{[fmtDuration(s.duration), money(s.price)].filter(Boolean).join(' · ')}</Text>
      </View>
      {selected ? (
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={14} color={colors.textOnAccent} strokeWidth={2.5} />
        </View>
      ) : (
        <ChevronRight size={18} color={colors.textMuted} />
      )}
    </Pressy>
  );
}

/**
 * Full-width photo that moves at half the scroll speed and stretches when the
 * page is pulled down past the top, like a native app header. `scrollY` comes
 * from the page's useScrollOffset / useAnimatedScrollHandler.
 */
export function ParallaxPhoto({ uri, height, scrollY, alt, children }: { uri: string | null | undefined; height: number; scrollY: SharedValue<number>; alt?: string; children?: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const style = useAnimatedStyle(() => {
    const y = scrollY.value;
    return {
      transform: [
        { translateY: y < 0 ? y / 2 : interpolate(y, [0, height], [0, height * 0.45], Extrapolation.CLAMP) },
        { scale: y < 0 ? 1 + -y / height : 1 },
      ],
    };
  });
  return (
    <View style={{ height, overflow: 'visible' }}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height }, style]}>
        <Photo uri={uri} rounded={0} style={{ flex: 1 }} alt={alt} />
        {/* Top wash so status-bar icons and floating buttons read on any photo, light or dark. */}
        {!!uri && (
          <LinearGradient
            pointerEvents="none"
            colors={[colors.scrim + '66', colors.scrim + '1F', 'transparent']}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 72 }}
          />
        )}
        {children}
      </Animated.View>
    </View>
  );
}
