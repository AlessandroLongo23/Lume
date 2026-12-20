import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { router } from 'expo-router';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { ChevronRight } from 'lucide-react-native';
import type { Appointment } from '@/lib/api';
import { capitalize, dayLabel, duration, money, relativeDays, STATUS, time } from '@/lib/format';
import { Card, StatusDot, Text } from './kit';
import { Avatar, Photo, Scrim } from './media';
import { radius, space, useTheme } from '@/theme';
import { enterUp, fadeOut, layout } from '@/theme/motion';

export const serviceNames = (a: Appointment) =>
  a.services.map((s) => s.name).join(', ') || a.products.map((p) => p.name).filter(Boolean).join(', ') || 'Visita';

export const operatorOf = (a: Appointment) => {
  const names = [...new Set(a.services.map((s) => s.operator).filter(Boolean))];
  return names.length ? `con ${names.join(' e ')}` : null;
};

const minutes = (a: Appointment) => a.services.reduce((m, s) => m + (s.duration ?? 0), 0);
export const photoOf = (a: Appointment) => a.services.find((s) => s.image_url)?.image_url ?? a.products.find((p) => p.image_url)?.image_url ?? null;
const leadOperator = (a: Appointment) => a.services.find((s) => s.operator) ?? null;

/** The hero on Home: the service photo with the date on it, then who and how long. */
export function NextAppointmentCard({ a }: { a: Appointment }) {
  const { colors } = useTheme();
  const st = STATUS[a.status];
  const rel = relativeDays(a.starts_at);
  const photo = photoOf(a);
  const op = leadOperator(a);
  const ink = photo ? colors.onScrim : colors.text;
  return (
    <Card padded={false} onPress={() => router.push(`/appuntamento/${a.fiche_id}`)} accessibilityLabel={`Prossimo appuntamento, ${dayLabel(a.starts_at)} alle ${time(a.starts_at)}, ${serviceNames(a)}`}>
      <View style={{ height: photo ? 176 : undefined, padding: space[5], justifyContent: 'flex-end', gap: 2 }}>
        {photo && (
          <>
            <Photo uri={photo} rounded={0} style={{ position: 'absolute', inset: 0 }} />
            <Scrim height="80%" />
          </>
        )}
        <View style={{ position: photo ? 'absolute' : 'relative', top: photo ? space[4] : 0, left: photo ? space[4] : 0, marginBottom: photo ? 0 : space[3], alignSelf: 'flex-start', paddingHorizontal: space[2], paddingVertical: 4, borderRadius: radius.md, backgroundColor: colors.surfaceRaised }}>
          <StatusDot tone={st.tone} label={st.label} />
        </View>
        <Text variant="bodyMedium" style={{ color: ink, opacity: photo ? 0.9 : 1 }}>{dayLabel(a.starts_at)}{rel ? ` · ${rel}` : ''}</Text>
        <Text variant="display" numeric style={{ color: ink }}>{time(a.starts_at)}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4], borderTopWidth: photo ? 0 : 1, borderTopColor: colors.line }}>
        <Avatar uri={op?.operator_avatar} name={op?.operator} size={40} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="bodyMedium" numberOfLines={1}>{serviceNames(a)}</Text>
          <Text variant="bodySm" tone="secondary">{[operatorOf(a), duration(minutes(a))].filter(Boolean).join(' · ')}</Text>
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
}

/** A list item: service photo, what, when and with whom, status. */
export function AppointmentRow({ a, last, index = 0 }: { a: Appointment; last?: boolean; index?: number }) {
  const { colors } = useTheme();
  const st = STATUS[a.status];
  const d = new Date(a.starts_at);
  const op = leadOperator(a);
  return (
    <Animated.View entering={enterUp(index)} exiting={fadeOut} layout={layout} style={{ marginBottom: last ? 0 : space[2] }}>
    <Card
      padded={false}
      onPress={() => router.push(`/appuntamento/${a.fiche_id}`)}
      accessibilityLabel={`${dayLabel(a.starts_at)} alle ${time(a.starts_at)}, ${serviceNames(a)}, ${st.label}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4], padding: space[3] }}>
        <View>
          <Photo uri={photoOf(a)} monogram={serviceNames(a)} style={{ width: 64, height: 64 }} />
          {!!op?.operator_avatar && (
            <View style={{ position: 'absolute', right: -6, bottom: -6, borderRadius: 14, borderWidth: 2, borderColor: colors.surfaceRaised }}>
              <Avatar uri={op.operator_avatar} name={op.operator} size={24} />
            </View>
          )}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="bodyMedium" numberOfLines={1}>{serviceNames(a)}</Text>
          <Text variant="bodySm" tone="secondary" numeric numberOfLines={1}>
            {[`${capitalize(format(d, 'EEE d MMM', { locale: it }))}, ${time(a.starts_at)}`, operatorOf(a)].filter(Boolean).join(' · ')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <StatusDot tone={st.tone} label={st.label} />
            {a.status === 'completed' && <Text variant="label" tone="secondary" numeric>{money(a.total)}</Text>}
          </View>
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </View>
    </Card>
    </Animated.View>
  );
}
