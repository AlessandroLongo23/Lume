import { useState, type ReactNode } from 'react';
import { Alert, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CalendarX2, Phone, RotateCcw } from 'lucide-react-native';
import { ApiError, cancelAppointment } from '@/lib/api';
import { useData } from '@/lib/data';
import { dayLabel, duration, money, STATUS, time } from '@/lib/format';
import { DetailPage } from '@/ui/DetailPage';
import { photoOf, serviceNames } from '@/ui/appointments';
import { Avatar, Photo } from '@/ui/media';
import { Button, Callout, Card, CountUp, EmptyState, SectionTitle, StatusDot, Text } from '@/ui/kit';
import { space, useTheme } from '@/theme';

export default function AppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { appointments, profiles, refresh } = useData();
  const [cancelling, setCancelling] = useState(false);
  const a = appointments.find((x) => x.fiche_id === id);
  const salon = profiles.find((p) => p.salon_id === a?.salon_id);

  if (!a) {
    return (
      <DetailPage image={null}>
        <EmptyState icon={CalendarX2} title="Appuntamento non trovato" action={<Button title="Torna indietro" onPress={() => router.back()} />} />
      </DetailPage>
    );
  }

  const st = STATUS[a.status];
  const upcoming = ['created', 'pending', 'pending_approval'].includes(a.status) && new Date(a.starts_at) > new Date();
  const rebookable = !upcoming && salon?.can_book;
  const firstService = a.services[0];

  function confirmCancel() {
    Alert.alert("Annullare l'appuntamento?", `${dayLabel(a!.starts_at)} alle ${time(a!.starts_at)}. Il salone riceve subito l'avviso.`, [
      { text: 'No, tienilo', style: 'cancel' },
      {
        text: 'Sì, annulla',
        style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            await cancelAppointment(a!.fiche_id);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            await refresh();
          } catch (e) {
            Alert.alert('Non è stato possibile annullare', e instanceof ApiError ? e.message : 'Riprova tra poco.');
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);
  }

  return (
    <DetailPage image={photoOf(a)} alt={serviceNames(a)}>
      <View style={{ gap: space[2] }}>
        <StatusDot tone={st.tone} label={st.label} />
        <Text variant="headline" accessibilityRole="header">{dayLabel(a.starts_at)}</Text>
        <Text variant="title" tone="secondary" numeric>
          {time(a.starts_at)}{a.ends_at ? ` – ${time(a.ends_at)}` : ''}
        </Text>
        {salon && <Text variant="body" tone="secondary">{salon.salon_name}</Text>}
      </View>

      {a.status === 'pending_approval' && (
        <Callout tone="warning">Il salone deve ancora confermare. Lo vedrai qui appena risponde.</Callout>
      )}

      {a.services.length > 0 && (
        <View>
          <SectionTitle>Servizi</SectionTitle>
          <Card padded={false}>
            {a.services.map((s, i) => (
              <Line
                key={i}
                leading={s.operator ? <Avatar uri={s.operator_avatar} name={s.operator} size={40} /> : <Photo uri={s.image_url} monogram={s.name} style={{ width: 40, height: 40 }} />}
                title={s.name}
                detail={[s.operator ? `con ${s.operator}` : null, duration(s.duration)].filter(Boolean).join(' · ')}
                value={money(s.price)}
                last={i === a.services.length - 1}
              />
            ))}
          </Card>
        </View>
      )}

      {a.products.length > 0 && (
        <View>
          <SectionTitle>Prodotti</SectionTitle>
          <Card padded={false}>
            {a.products.map((p, i) => (
              <Line key={i} leading={<Photo uri={p.image_url} monogram={p.name} style={{ width: 40, height: 40 }} />} title={p.name ?? 'Prodotto'} detail={p.quantity && p.quantity > 1 ? `${p.quantity} pezzi` : null} value={money(p.price)} last={i === a.products.length - 1} />
            ))}
          </Card>
        </View>
      )}

      {(a.status === 'completed' || a.total > 0) && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: space[1] }}>
          <Text variant="bodyMedium" tone="secondary">{a.status === 'completed' ? 'Totale pagato' : 'Totale previsto'}</Text>
          <CountUp value={a.total} format={money} />
        </View>
      )}

      {upcoming && (
        <View style={{ gap: space[3] }}>
          {a.can_cancel ? (
            <Button variant="ghost-destructive" icon={CalendarX2} title="Annulla appuntamento" loading={cancelling} onPress={confirmCancel} />
          ) : (
            <>
              <Text variant="bodySm" tone="muted" style={{ textAlign: 'center' }}>
                {`Mancano meno di ${salon?.cancel_window_hours ?? 24} ore: per spostarlo o annullarlo chiama il salone.`}
              </Text>
              {!!salon?.salon_phone && (
                <Button icon={Phone} title="Chiama il salone" onPress={() => Linking.openURL(`tel:${salon.salon_phone!.replace(/\s/g, '')}`)} />
              )}
            </>
          )}
        </View>
      )}

      {rebookable && firstService && (
        <Button
          variant="primary"
          icon={RotateCcw}
          title="Prenota di nuovo"
          onPress={() => router.push({ pathname: '/prenota', params: { again: firstService.name } })}
        />
      )}
    </DetailPage>
  );
}

function Line({ title, detail, value, last, leading }: { title: string; detail?: string | null; value: string; last?: boolean; leading?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4], borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium">{title}</Text>
        {!!detail && <Text variant="bodySm" tone="secondary">{detail}</Text>}
      </View>
      <Text variant="bodyMedium" numeric>{value}</Text>
    </View>
  );
}
