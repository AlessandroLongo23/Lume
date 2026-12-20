import { useEffect, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { addMonths, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, startOfMonth, startOfWeek, eachDayOfInterval } from 'date-fns';
import { it } from 'date-fns/locale';
import { Check, ChevronLeft, ChevronRight, Users } from 'lucide-react-native';
import { capitalize } from '@/lib/format';
import { Pressy, Text } from './kit';
import { Photo } from './media';
import { fonts, radius, space, useTheme } from '@/theme';
import { ease, fadeIn, motion } from '@/theme/motion';

// ─── Stepper ─────────────────────────────────────────────────────────────

const DOT = 28;

/**
 * The booking steps in a row: a numbered dot per step joined by a track that
 * fills as the client moves on (320ms, ease-out). Done steps show a check and
 * take the client back when tapped; steps ahead are muted and inert.
 */
export function Stepper({ steps, current, onStep }: { steps: string[]; current: number; onStep: (i: number) => void }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(current);
  useEffect(() => {
    p.set(reduce ? current : withTiming(current, { duration: motion.slow, easing: ease.out }));
  }, [current, p, reduce]);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Passo ${current + 1} di ${steps.length}: ${steps[current]}`}
      style={{ flexDirection: 'row' }}
    >
      {steps.map((label, i) => (
        <StepItem key={label} label={label} index={i} count={steps.length} current={current} p={p} onPress={() => onStep(i)} />
      ))}
    </View>
  );
}

function StepItem({ label, index, count, current, p, onPress }: { label: string; index: number; count: number; current: number; p: SharedValue<number>; onPress: () => void }) {
  const { colors } = useTheme();
  const done = index < current;
  const active = index === current;
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: space[2] }}>
      <View style={{ height: DOT, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
        {index > 0 && <Track p={p} from={index - 0.5} side="left" />}
        {index < count - 1 && <Track p={p} from={index} side="right" />}
        <Pressable
          disabled={!done}
          accessibilityRole="button"
          accessibilityLabel={`Torna a ${label}`}
          accessibilityElementsHidden={!done}
          hitSlop={10}
          onPress={() => {
            Haptics.selectionAsync();
            onPress();
          }}
          style={{
            width: DOT,
            height: DOT,
            borderRadius: DOT / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: done ? colors.accent : colors.bg,
            borderWidth: done ? 0 : active ? 2 : 1,
            borderColor: active ? colors.accent : colors.edge,
          }}
        >
          {done ? (
            <Check size={15} color={colors.textOnAccent} strokeWidth={2.5} />
          ) : (
            <Text variant="label" numeric style={{ color: active ? colors.accent : colors.textMuted, fontFamily: active ? fonts.semibold : fonts.medium }}>
              {String(index + 1)}
            </Text>
          )}
        </Pressable>
      </View>
      <Text variant="caption" numberOfLines={1} style={{ color: active ? colors.text : done ? colors.textSecondary : colors.textMuted }}>
        {label}
      </Text>
    </View>
  );
}

/** Half of the line between two dots; fills while progress runs from `from` to `from + 0.5`. */
function Track({ p, from, side }: { p: SharedValue<number>; from: number; side: 'left' | 'right' }) {
  const { colors } = useTheme();
  const fill = useAnimatedStyle(() => ({ width: `${interpolate(p.value, [from, from + 0.5], [0, 100], Extrapolation.CLAMP)}%` }));
  return (
    <View
      style={{
        position: 'absolute',
        top: DOT / 2 - 1,
        height: 2,
        left: side === 'left' ? 0 : '50%',
        right: side === 'left' ? '50%' : 0,
        backgroundColor: colors.line,
        overflow: 'hidden',
      }}
    >
      <Animated.View style={[{ height: 2, backgroundColor: colors.accent }, fill]} />
    </View>
  );
}

// ─── Month calendar ──────────────────────────────────────────────────────

const WEEKDAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/**
 * One month, Monday first. Closed days and days outside the booking window
 * are faint and inert; today carries a small dot; the chosen day is a filled
 * indigo circle. The arrows move a month at a time within [first, last].
 */
export function MonthCalendar({
  month,
  first,
  last,
  selected,
  isDisabled,
  onMonth,
  onSelect,
}: {
  month: Date;
  first: Date;
  last: Date;
  selected: Date | null;
  isDisabled: (d: Date) => boolean;
  onMonth: (m: Date) => void;
  onSelect: (d: Date) => void;
}) {
  const { colors } = useTheme();
  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) }),
    [month],
  );
  const canPrev = startOfMonth(month) > startOfMonth(first);
  const canNext = startOfMonth(month) < startOfMonth(last);
  const arrow = (dir: -1 | 1, enabled: boolean) => {
    const Icon = dir < 0 ? ChevronLeft : ChevronRight;
    return (
      <Pressy
        accessibilityRole="button"
        accessibilityLabel={dir < 0 ? 'Mese precedente' : 'Mese successivo'}
        disabled={!enabled}
        hitSlop={6}
        onPress={() => {
          Haptics.selectionAsync();
          onMonth(addMonths(month, dir));
        }}
        style={({ pressed }) => ({
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? colors.active : 'transparent',
          opacity: enabled ? 1 : 0.3,
        })}
      >
        <Icon size={20} color={colors.text} />
      </Pressy>
    );
  };

  return (
    <View style={{ backgroundColor: colors.surfaceRaised, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: space[3], gap: space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space[2] }}>
        <Text variant="subtitle" accessibilityRole="header">{capitalize(format(month, 'MMMM yyyy', { locale: it }))}</Text>
        <View style={{ flexDirection: 'row', gap: space[1] }}>
          {arrow(-1, canPrev)}
          {arrow(1, canNext)}
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} variant="caption" tone="muted" style={{ width: `${100 / 7}%`, textAlign: 'center' }}>{w}</Text>
        ))}
      </View>
      <Animated.View key={format(month, 'yyyy-MM')} entering={fadeIn()} style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {days.map((d) => {
          const inMonth = isSameMonth(d, month);
          if (!inMonth) return <View key={+d} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const off = isDisabled(d);
          const on = !!selected && isSameDay(d, selected);
          const today = isToday(d);
          return (
            <View key={+d} style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Pressable
                disabled={off}
                accessibilityRole="button"
                accessibilityLabel={`${format(d, 'EEEE d MMMM', { locale: it })}${off ? ', non disponibile' : ''}${today ? ', oggi' : ''}`}
                accessibilityState={{ selected: on, disabled: off }}
                onPress={() => {
                  Haptics.selectionAsync();
                  onSelect(d);
                }}
                style={({ pressed }) => ({
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? colors.buttonAccentBg : pressed ? colors.active : 'transparent',
                })}
              >
                <Text
                  numeric
                  style={{
                    fontSize: 16,
                    fontFamily: on || today ? fonts.semibold : fonts.regular,
                    color: on ? colors.buttonAccentFg : off ? colors.textMuted : colors.text,
                    opacity: off && !on ? 0.5 : 1,
                  }}
                >
                  {format(d, 'd')}
                </Text>
                {today && !on && <View style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.accent }} />}
              </Pressable>
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
}

// ─── People ──────────────────────────────────────────────────────────────

/**
 * A person to book with, as a large card: their photo (or a group icon for
 * "Chiunque"), the name under it. The chosen card gets a 2px indigo edge and
 * a check, drawn over the card so nothing shifts.
 */
export function PersonCard({ name, detail, avatar, anyone, selected, width, onPress }: { name: string; detail?: string; avatar?: string | null; anyone?: boolean; selected: boolean; width: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressy
      accessibilityRole="button"
      accessibilityLabel={detail ? `${name}, ${detail}` : name}
      accessibilityState={{ selected }}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={{ width, borderRadius: radius.xl, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}
    >
      {anyone ? (
        <View style={{ height: width, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.hover }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
            <Users size={28} color={colors.textSecondary} strokeWidth={1.75} />
          </View>
        </View>
      ) : (
        <Photo uri={avatar} monogram={name} rounded={0} alt={name} style={{ height: width }} />
      )}
      <View style={{ paddingHorizontal: space[3], paddingVertical: space[3], gap: 2 }}>
        <Text variant="bodyMedium" numberOfLines={1}>{name}</Text>
        <Text variant="bodySm" tone="secondary" numberOfLines={1}>{detail ?? ' '}</Text>
      </View>
      {selected && (
        <Animated.View entering={fadeIn()} pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: radius.xl, borderWidth: 2, borderColor: colors.accent }}>
          <View style={{ position: 'absolute', top: space[2], right: space[2], width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={15} color={colors.textOnAccent} strokeWidth={2.5} />
          </View>
        </Animated.View>
      )}
    </Pressy>
  );
}
