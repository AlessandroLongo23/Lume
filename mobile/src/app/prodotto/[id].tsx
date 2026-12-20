import { ActivityIndicator, Linking, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Droplet, Phone, Store, Tag } from 'lucide-react-native';
import { useCatalog, useData } from '@/lib/data';
import { money } from '@/lib/format';
import { DetailPage, Fact } from '@/ui/DetailPage';
import { Button, Callout, Text } from '@/ui/kit';
import { space, useTheme } from '@/theme';

/** Products are sold at the desk: the page informs, the action is a call. */
export default function ProductDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useData();
  const { data } = useCatalog();
  const { colors } = useTheme();
  const p = data?.products.find((x) => x.id === id);
  if (!p) return <ActivityIndicator color={colors.textMuted} style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <DetailPage
      image={p.image_url}
      alt={p.name}
      footer={
        profile?.salon_phone ? (
          <Button size="lg" icon={Phone} title="Chiedi al salone" onPress={() => Linking.openURL(`tel:${profile.salon_phone!.replace(/\s/g, '')}`)} />
        ) : undefined
      }
    >
      <View style={{ gap: space[2] }}>
        {!!p.brand && <Text variant="label" tone="muted">{p.brand}</Text>}
        <Text variant="headline" accessibilityRole="header">{p.name}</Text>
        {!!p.category && <Text variant="bodySm" tone="secondary">{p.category}</Text>}
      </View>

      <View style={{ flexDirection: 'row', gap: space[6] }}>
        {p.price !== null && <Fact icon={Tag} label="Prezzo" value={money(p.price)} />}
        {!!p.size_ml && <Fact icon={Droplet} label="Formato" value={`${p.size_ml} ml`} />}
      </View>

      {!!p.description && <Text variant="body" tone="secondary">{p.description}</Text>}

      <Callout tone={p.available ? 'info' : 'warning'} icon={Store}>
        {p.available
          ? 'Lo trovi in salone: chiedilo alla prossima visita e ti consigliamo come usarlo.'
          : 'Al momento è esaurito. Chiedi al salone quando torna disponibile.'}
      </Callout>
    </DetailPage>
  );
}
