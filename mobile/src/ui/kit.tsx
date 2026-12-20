import { forwardRef, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text as RNText,
  TextInput,
  View,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import type { LucideProps } from 'lucide-react-native';
import { control, fonts, radius, space, type, useTheme, type Colors } from '@/theme';
import { ease, motion } from '@/theme/motion';

type Icon = ComponentType<LucideProps>;

// ─── Text ────────────────────────────────────────────────────────────────
type Variant = keyof typeof type;
type Tone = 'default' | 'secondary' | 'muted' | 'accent' | 'danger' | 'success' | 'warning' | 'onAccent';

const toneColor = (c: Colors, tone: Tone) =>
  ({
    default: c.text,
    secondary: c.textSecondary,
    muted: c.textMuted,
    accent: c.accent,
    danger: c.dangerFg,
    success: c.successFg,
    warning: c.warningFg,
    onAccent: c.textOnAccent,
  })[tone];

/**
 * Every text in the app. Two alignment rules live here so screens never
 * fight them: Android's extra font padding is off (Geist then centres the
 * same on both platforms), and a size override without a line height gets
 * one that fits (a 26px digit in a 24px line box sits low).
 */
export function Text({
  variant = 'body',
  tone = 'default',
  numeric,
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: Tone; numeric?: boolean }) {
  const { colors } = useTheme();
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const fit = flat?.fontSize && !flat.lineHeight ? { lineHeight: Math.round(flat.fontSize * 1.25) } : null;
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      style={[type[variant], base, { color: toneColor(colors, tone) }, numeric && tabular, flat, fit]}
      {...rest}
    />
  );
}
const base: TextStyle = Platform.OS === 'android' ? { includeFontPadding: false } : {};
const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

// ─── Press feedback ──────────────────────────────────────────────────────
/**
 * Pressable that shrinks a hair while held (0.98, 120ms ease-out) and comes
 * back the same way: the one press response in the system. No lift, no bounce.
 */
export function Pressy({
  children,
  style,
  scaleTo = 0.98,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  scaleTo?: number;
}) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  const [pressed, setPressed] = useState(false);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(p.value, [0, 1], [1, scaleTo]) }] }));
  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <Pressable
      disabled={disabled}
      onPressIn={(e) => {
        setPressed(true);
        if (!reduce) p.set(withTiming(1, { duration: motion.fast, easing: ease.out }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        p.set(withTiming(0, { duration: motion.fast, easing: ease.out }));
        onPressOut?.(e);
      }}
      {...rest}
    >
      <Animated.View style={[resolved, anim]}>{typeof children === 'function' ? children({ pressed }) : children}</Animated.View>
    </Pressable>
  );
}

// ─── Button ──────────────────────────────────────────────────────────────
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'ghost-destructive';

export function Button({
  title,
  onPress,
  variant = 'secondary',
  size = 'md',
  icon: IconCmp,
  loading,
  disabled,
  style,
  haptic = variant === 'primary',
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  title: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: Icon;
  loading?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;
  const fg =
    variant === 'primary' ? colors.buttonAccentFg : variant === 'ghost-destructive' ? colors.dangerFg : variant === 'ghost' ? colors.textSecondary : colors.buttonSecondaryFg;
  const label = size === 'sm' ? type.label : type.bodyMedium;
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPress={(e) => {
        if (haptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.(e);
      }}
      hitSlop={size === 'sm' ? 6 : 0}
      style={({ pressed }) => [
        {
          height: control[size],
          paddingHorizontal: size === 'sm' ? space[3] : space[5],
          borderRadius: radius.lg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space[2],
          opacity: disabled ? 0.45 : 1,
        },
        variant === 'primary' && { backgroundColor: pressed ? colors.buttonAccentBgActive : colors.buttonAccentBg },
        variant === 'secondary' && {
          backgroundColor: pressed ? colors.buttonSecondaryBgHover : colors.buttonSecondaryBg,
          borderWidth: 1,
          borderColor: pressed ? colors.edgeHover : colors.edge,
        },
        (variant === 'ghost' || variant === 'ghost-destructive') && {
          backgroundColor: pressed ? (variant === 'ghost' ? colors.active : colors.dangerBg) : 'transparent',
        },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {IconCmp && <IconCmp size={size === 'sm' ? 16 : 18} color={fg} strokeWidth={1.75} />}
          <RNText style={[label, base, { color: fg }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
            {title}
          </RNText>
        </>
      )}
    </Pressy>
  );
}

// ─── Surfaces ────────────────────────────────────────────────────────────
/** Flat card on a hairline. With onPress, the edge darkens and it shrinks a hair; nothing lifts. */
export function Card({
  children,
  onPress,
  style,
  padded = true,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const surface: ViewStyle = {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    padding: padded ? space[5] : 0,
    overflow: 'hidden',
  };
  if (!onPress) return <View style={[surface, style]}>{children}</View>;
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      scaleTo={0.985}
      style={({ pressed }) => [surface, pressed && { borderColor: colors.edgeHover }, style]}
    >
      {children}
    </Pressy>
  );
}

/** One row of a list: leading slot, title and detail, trailing slot. Rows divide with a hairline. */
export function Row({
  title,
  detail,
  leading,
  trailing,
  onPress,
  last,
  titleTone = 'default',
}: {
  title: string;
  detail?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  last?: boolean;
  titleTone?: Tone;
}) {
  const { colors } = useTheme();
  const content = (pressed: boolean) => (
    <View
      style={{
        minHeight: 64,
        paddingVertical: space[3],
        paddingHorizontal: space[4],
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[3],
        backgroundColor: pressed ? colors.active : 'transparent',
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth * 2,
        borderBottomColor: colors.line,
      }}
    >
      {leading && <View style={{ minWidth: 40, alignItems: 'center', justifyContent: 'center' }}>{leading}</View>}
      <View style={{ flex: 1, gap: 2, justifyContent: 'center' }}>
        <Text variant="bodyMedium" tone={titleTone} numberOfLines={2}>{title}</Text>
        {!!detail && <Text variant="bodySm" tone="secondary" numberOfLines={2}>{detail}</Text>}
      </View>
      {trailing}
    </View>
  );
  if (!onPress) return content(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} onPress={onPress}>
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

// ─── Status ──────────────────────────────────────────────────────────────
export function StatusDot({ tone, label }: { tone: 'success' | 'warning' | 'neutral' | 'danger'; label: string }) {
  const { colors } = useTheme();
  const ink = tone === 'neutral' ? colors.textSecondary : colors[`${tone}Fg` as 'successFg'];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: ink }} />
      <RNText style={[type.label, base, { color: ink }]}>{label}</RNText>
    </View>
  );
}

/** Soft feedback block: a fill, an ink and a line of one status hue. The icon sits on the first line. */
export function Callout({ tone = 'info', children, icon: IconCmp }: { tone?: 'info' | 'warning' | 'danger' | 'success'; children: ReactNode; icon?: Icon }) {
  const { colors } = useTheme();
  const bg = colors[`${tone}Bg` as 'infoBg'];
  const fg = colors[`${tone}Fg` as 'infoFg'];
  const line = colors[`${tone}Border` as 'infoBorder'];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[3], padding: space[4], borderRadius: radius.lg, backgroundColor: bg, borderWidth: 1, borderColor: line }}>
      {IconCmp && (
        <View style={{ height: type.bodySm.lineHeight, justifyContent: 'center' }}>
          <IconCmp size={18} color={fg} strokeWidth={1.75} />
        </View>
      )}
      <RNText style={[type.bodySm, base, { color: fg, flex: 1 }]}>{children}</RNText>
    </View>
  );
}

// ─── Selection ───────────────────────────────────────────────────────────
/** Segmented toggle. One selected fill glides to the chosen item (180ms, ease-glide). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(index);
  useEffect(() => {
    x.set(reduce ? index : withTiming(index, { duration: motion.glide, easing: ease.glide }));
  }, [index, x, reduce]);
  const seg = width / options.length;
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * seg }] }));
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 6)}
      style={{ flexDirection: 'row', backgroundColor: colors.hover, borderRadius: radius.lg, padding: 3, height: 44 }}
    >
      {width > 0 && (
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 3,
              bottom: 3,
              left: 3,
              width: seg,
              borderRadius: radius.md + 1,
              backgroundColor: colors.surfaceRaised,
              borderWidth: 1,
              borderColor: colors.line,
            },
            pill,
          ]}
        />
      )}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (!selected) Haptics.selectionAsync();
              onChange(o.value);
            }}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          >
            <RNText style={[type.label, base, { fontSize: 14, lineHeight: 18, color: selected ? colors.text : colors.textSecondary, fontFamily: selected ? fonts.medium : fonts.regular }]}>
              {o.label}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Chip with the shared `selected` look: active overlay, full-strength text,
 * weight 500. The fill and edge cross-fade (120ms) instead of snapping.
 */
export function Chip({ label, selected, onPress, disabled, detail, height = 44 }: { label: string; selected?: boolean; onPress?: () => void; disabled?: boolean; detail?: string; height?: number }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const s = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    s.set(reduce ? (selected ? 1 : 0) : withTiming(selected ? 1 : 0, { duration: motion.fast, easing: ease.out }));
  }, [selected, s, reduce]);
  const anim = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(s.value, [0, 1], ['transparent', colors.active]),
    borderColor: interpolateColor(s.value, [0, 1], [colors.edge, colors.edgeHover]),
  }));
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync();
        onPress?.();
      }}
    >
      <Animated.View
        style={[
          { height, paddingHorizontal: space[4], borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, opacity: disabled ? 0.4 : 1 },
          anim,
        ]}
      >
        <RNText
          style={[type.bodyMedium, base, { fontSize: 15, lineHeight: 20, color: selected ? colors.text : colors.textSecondary, fontFamily: selected ? fonts.medium : fonts.regular, fontVariant: ['tabular-nums'] }]}
        >
          {label}
        </RNText>
        {!!detail && <RNText style={[type.caption, base, { color: colors.textMuted }]}>{detail}</RNText>}
      </Animated.View>
    </Pressy>
  );
}

// ─── Fields ──────────────────────────────────────────────────────────────
/**
 * Text field. The edge is always 1px; focus adds a 2px indigo ring on top of
 * it (faded in, 120ms), so the content never shifts when the field is tapped.
 * Single-line inputs get a fixed height and no line height: on iOS a
 * TextInput line height moves the text and placeholder off centre.
 */
export const Field = forwardRef<TextInputInstance, TextInputProps & { label?: string; leading?: ReactNode; error?: string | null }>(
  function Field({ label, leading, error, style, multiline, ...rest }, ref) {
    const { colors } = useTheme();
    const reduce = useReducedMotion();
    const focus = useSharedValue(0);
    const ring = useAnimatedStyle(() => ({ opacity: focus.value }));
    const setFocus = (v: number) => {
      focus.set(reduce ? v : withTiming(v, { duration: motion.fast, easing: ease.out }));
    };
    return (
      <View style={{ gap: space[2] }}>
        {!!label && <Text variant="label" tone="secondary">{label}</Text>}
        <View
          style={{
            flexDirection: 'row',
            alignItems: multiline ? 'flex-start' : 'center',
            height: multiline ? undefined : control.md,
            minHeight: control.md,
            borderRadius: radius.lg,
            backgroundColor: colors.controlBg,
            borderWidth: 1,
            borderColor: error ? colors.dangerFg : colors.edge,
            paddingHorizontal: space[4],
            gap: space[3],
          }}
        >
          {leading && <View style={{ height: multiline ? 44 : undefined, justifyContent: 'center' }}>{leading}</View>}
          <TextInput
            ref={ref}
            multiline={multiline}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            onFocus={(e) => {
              setFocus(1);
              rest.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocus(0);
              rest.onBlur?.(e);
            }}
            style={[
              { fontFamily: fonts.regular, fontSize: 16, color: colors.text, flex: 1, padding: 0, margin: 0 },
              Platform.OS === 'web' && { outlineWidth: 0 },
              multiline ? { lineHeight: 22, paddingVertical: space[3], minHeight: 88, textAlignVertical: 'top' } : { height: '100%' },
              Platform.OS === 'android' && { includeFontPadding: false },
              style,
            ]}
            {...rest}
          />
          <Animated.View
            pointerEvents="none"
            style={[{ position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.ringFocus }, ring]}
          />
        </View>
        {!!error && <Text variant="bodySm" tone="danger">{error}</Text>}
      </View>
    );
  },
);

// ─── Figures ─────────────────────────────────────────────────────────────
/**
 * A number that counts up to its value once (600ms, ease-out): the "count"
 * motion token. Shows the final value straight away under Reduce Motion.
 */
export function CountUp({ value, format, variant = 'title', tone }: { value: number; format: (n: number) => string; variant?: Variant; tone?: Tone }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / motion.count);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(t < 1 ? Math.round(value * eased * 100) / 100 : value);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return <Text variant={variant} tone={tone} numeric>{format(reduce ? value : shown)}</Text>;
}

// ─── Layout bits ─────────────────────────────────────────────────────────
export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space[3], minHeight: 20 }}>
      <Text variant="label" tone="secondary">{children}</Text>
      {action}
    </View>
  );
}

export function IconTile({ icon: IconCmp, size = 40 }: { icon: Icon; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), backgroundColor: colors.hover, alignItems: 'center', justifyContent: 'center' }}>
      <IconCmp size={Math.round(size * 0.45)} color={colors.textSecondary} strokeWidth={1.75} />
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: Icon; title: string; body?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: space[3], paddingVertical: space[10], paddingHorizontal: space[6], backgroundColor: colors.hover, borderRadius: radius.xl }}>
      <IconTile icon={icon} size={48} />
      <Text variant="subtitle" style={{ textAlign: 'center' }}>{title}</Text>
      {!!body && <Text variant="bodySm" tone="secondary" style={{ textAlign: 'center' }}>{body}</Text>}
      {action && <View style={{ marginTop: space[2] }}>{action}</View>}
    </View>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: 1, backgroundColor: colors.line }} />;
}
