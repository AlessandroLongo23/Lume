import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { CalendarPlus, History } from 'lucide-react-native';
import { useData, useSplitAppointments } from '@/lib/data';
import { monthLabel } from '@/lib/format';
import { Screen } from '@/ui/Screen';
import { AppointmentRow } from '@/ui/appointments';
import { Button, EmptyState, Segmented, SectionTitle } from '@/ui/kit';

type Tab = 'next' | 'past';

export default function Appuntamenti() {
  const { refresh, profile } = useData();
  const { upcoming, past } = useSplitAppointments();
  const [tab, setTab] = useState<Tab>('next');

  // Past visits grouped by month, latest first.
  const months = useMemo(() => {
    const groups = new Map<string, typeof past>();
    for (const a of past) {
      const key = monthLabel(a.starts_at);
      groups.set(key, [...(groups.get(key) ?? []), a]);
    }
    return [...groups.entries()];
  }, [past]);

  return (
    <Screen title="Appuntamenti" onRefresh={refresh}>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'next', label: upcoming.length ? `In programma · ${upcoming.length}` : 'In programma' },
          { value: 'past', label: 'Passati' },
        ]}
      />

      {tab === 'next' &&
        (upcoming.length ? (
          <View>{upcoming.map((a, i) => <AppointmentRow key={a.fiche_id} a={a} index={i} last={i === upcoming.length - 1} />)}</View>
        ) : (
          <EmptyState
            icon={CalendarPlus}
            title="Nessun appuntamento in programma"
            action={profile?.can_book ? <Button variant="primary" title="Prenota" onPress={() => router.push('/prenota')} /> : undefined}
          />
        ))}

      {tab === 'past' &&
        (months.length ? (
          months.map(([month, list]) => (
            <View key={month}>
              <SectionTitle>{month}</SectionTitle>
              {list.map((a, i) => <AppointmentRow key={a.fiche_id} a={a} index={i} last={i === list.length - 1} />)}
            </View>
          ))
        ) : (
          <EmptyState icon={History} title="Ancora nessuna visita" body="Qui trovi lo storico: servizi, prodotti e quanto hai speso." />
        ))}
    </Screen>
  );
}
