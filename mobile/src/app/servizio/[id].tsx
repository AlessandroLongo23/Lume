import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated from 'react-native-reanimated';
import { enterUp } from '@/theme/motion';
import { CalendarPlus, Clock3, Phone, Tag } from 'lucide-react-native';
import { fetchOperators, type Operator } from '@/lib/api';
import { useCatalog, useData } from '@/lib/data';
import { duration, money } from '@/lib/format';
import { DetailPage, Fact } from '@/ui/DetailPage';
import { Avatar } from '@/ui/media';
import { Button, Text } from '@/ui/kit';
import { space, useTheme } from '@/theme';

export default function ServiceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useData();
  const { data } = useCatalog();
  const { colors } = useTheme();
  const s = data?.services.find((x) => x.id === id);
  const [team, setTeam] = useState<{ serviceId: string; list: Operator[] } | null>(null);
  const salonId = profile?.salon_id;
  const bookable = !!s?.bookable && !!profile?.can_book;

  useEffect(() => {
    if (!salonId || !id || !bookable) return;
    let live = true;
    fetchOperators(salonId, id)
      .then((list) => live && setTeam({ serviceId: id, list }))
      .catch(() => live && setTeam({ serviceId: id, list: [] }));
    return () => {
      live = false;
    };
  }, [salonId, id, bookable]);

  if (!s) return <ActivityIndicator color={colors.textMuted} style={{ flex: 1, backgroundColor: colors.bg }} />;
  const who = team?.serviceId === id ? team.list : [];

  return (
    <DetailPage
      image={s.image_url}
      alt={s.name}
      footer={
        bookable ? (
          <Button variant="primary" size="lg" icon={CalendarPlus} title={`Prenota · ${money(s.price)}`} onPress={() => router.push({ pathname: '/prenota', params: { service: s.id } })} />
        ) : profile?.salon_phone ? (
          <Button size="lg" icon={Phone} title="Chiama per prenotare" onPress={() => Linking.openURL(`tel:${profile.salon_phone!.replace(/\s/g, '')}`)} />
        ) : undefined
      }
    >
      <View style={{ gap: space[2] }}>
        {!!s.category && <Text variant="label" tone="muted">{s.category}</Text>}
        <Text variant="headline" accessibilityRole="header">{s.name}</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: space[6] }}>
        {!!s.duration && <Fact icon={Clock3} label="Durata" value={duration(s.duration)} />}
        {s.price !== null && <Fact icon={Tag} label="Prezzo" value={money(s.price)} />}
      </View>

      <Text variant="body" tone="secondary">
        {s.description || 'Chiedi pure al salone per qualsiasi dettaglio su questo servizio.'}
      </Text>

      {who.length > 0 && (
        <View style={{ gap: space[3] }}>
          <Text variant="subtitle">Chi lo fa</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4] }}>
            {who.map((o, i) => (
              <Animated.View key={o.id} entering={enterUp(i, 120)} style={{ alignItems: 'center', gap: space[2], width: 64 }}>
                <Avatar uri={o.avatar_url} name={o.first_name} size={56} />
                <Text variant="label" numberOfLines={1}>{o.first_name}</Text>
              </Animated.View>
            ))}
          </View>
        </View>
      )}

      {!bookable && (
        <Text variant="bodySm" tone="muted">Questo servizio non si prenota dall&apos;app: chiama il salone per fissarlo.</Text>
      )}
    </DetailPage>
  );
}
