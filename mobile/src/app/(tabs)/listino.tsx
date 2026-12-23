import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { router, useLocalSearchParams } from 'expo-router';
import { PackageOpen, Search } from 'lucide-react-native';
import { useCatalog, useData } from '@/lib/data';
import { Screen } from '@/ui/Screen';
import { Button, Chip, EmptyState, Field, Segmented, Text } from '@/ui/kit';
import { ProductCard, ServiceRow } from '@/ui/media';
import { gutter, space, useTheme } from '@/theme';
import { enterUp } from '@/theme/motion';

type Tab = 'services' | 'products';
const ALL = 'Tutti';

const matches = (q: string, ...fields: (string | null)[]) => !q || fields.some((f) => f?.toLowerCase().includes(q.toLowerCase()));
const categoriesOf = (items: { category: string | null }[]) => [ALL, ...new Set(items.map((i) => i.category ?? 'Altro'))];

export default function Listino() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const { profile, loading } = useData();
  const { data, error, reload } = useCatalog();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>(params.tab === 'products' ? 'products' : 'services');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL);

  const items = useMemo(() => (tab === 'services' ? data?.services : data?.products) ?? [], [data, tab]);
  const categories = useMemo(() => categoriesOf(items), [items]);
  const cat = categories.includes(category) ? category : ALL;
  const visible = new Set(
    items
      .filter((i) => (cat === ALL || (i.category ?? 'Altro') === cat) && matches(query, i.name, i.category, 'brand' in i ? i.brand : null, i.description))
      .map((i) => i.id),
  );
  const colW = (width - gutter * 2 - space[3]) / 2;

  return (
    <Screen title="Listino" subtitle={profile?.salon_name} onRefresh={reload}>
      <Segmented<Tab>
        value={tab}
        onChange={(t) => {
          setTab(t);
          setCategory(ALL);
        }}
        options={[
          { value: 'services', label: 'Servizi' },
          { value: 'products', label: 'Prodotti' },
        ]}
      />
      <Field
        value={query}
        onChangeText={setQuery}
        placeholder={tab === 'services' ? 'Cerca un servizio' : 'Cerca un prodotto o una marca'}
        leading={<Search size={18} color={colors.textMuted} />}
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel="Cerca nel listino"
      />

      {categories.length > 2 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter, marginTop: -space[2] }} contentContainerStyle={{ paddingHorizontal: gutter, gap: space[2] }}>
          {categories.map((c) => <Chip key={c} label={c} selected={c === cat} onPress={() => setCategory(c)} />)}
        </ScrollView>
      )}

      {!profile && !loading && <EmptyState icon={PackageOpen} title="Nessun salone collegato" />}
      {!data && !error && (profile || loading) && <ActivityIndicator color={colors.textMuted} style={{ marginTop: space[8] }} />}
      {error && <EmptyState icon={PackageOpen} title="Listino non disponibile" body="Controlla la connessione e riprova." action={<Button title="Riprova" onPress={reload} />} />}
      {data && visible.size === 0 && (
        <EmptyState icon={query ? Search : PackageOpen} title={query ? 'Nessun risultato' : tab === 'services' ? 'Nessun servizio' : 'Nessun prodotto in vendita'} />
      )}

      {data && tab === 'services' && visible.size > 0 && (
        <View style={{ gap: space[1], marginHorizontal: -space[2] }}>
          {data.services
            .filter((s) => visible.has(s.id))
            .map((s, i) => (
              <Animated.View key={`${tab}-${s.id}`} entering={enterUp(i)}>
                <ServiceRow s={s} onPress={() => router.push(`/servizio/${s.id}`)} />
              </Animated.View>
            ))}
        </View>
      )}

      {data && tab === 'products' && visible.size > 0 && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space[3], rowGap: space[5] }}>
            {data.products
              .filter((p) => visible.has(p.id))
              .map((p, i) => (
                <Animated.View key={`${tab}-${p.id}`} entering={enterUp(i)}>
                  <ProductCard p={p} width={colW} onPress={() => router.push(`/prodotto/${p.id}`)} />
                </Animated.View>
              ))}
          </View>
          <Text variant="bodySm" tone="muted" style={{ textAlign: 'center' }}>
            I prodotti si acquistano in salone. Chiedi pure un consiglio alla prossima visita.
          </Text>
        </>
      )}
    </Screen>
  );
}
