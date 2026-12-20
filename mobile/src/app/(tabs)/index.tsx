import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarPlus, ChevronDown, ChevronRight, MapPin, Phone } from 'lucide-react-native';
import { useCatalog, useData, useSplitAppointments } from '@/lib/data';
import { dayLabel, openingLine, time } from '@/lib/format';
import { NextAppointmentCard, serviceNames } from '@/ui/appointments';
import { Avatar, ParallaxPhoto, Photo, ProductCard, Rail, Scrim, ServiceCard } from '@/ui/media';
import { Button, Callout, Card, EmptyState, Row, Text } from '@/ui/kit';
import { useActionSheet } from '@/ui/useActionSheet';
import { usePhotoStatusBar } from '@/ui/useLightStatusBar';
import { gutter, radius, space, useTheme } from '@/theme';
import { enterUp, fadeIn } from '@/theme/motion';

const HERO = 300;

export default function Home() {
  const { profile, profiles, loading, error, refresh, selectSalon } = useData();
  const { upcoming, past } = useSplitAppointments();
  const { data: catalog, reload } = useCatalog();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pickSalon = useActionSheet();
  const [refreshing, setRefreshing] = useState(false);
  const scrollY = useSharedValue(0);
  const statusBackdrop = usePhotoStatusBar(!!profile?.salon_cover_url, scrollY, HERO);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });

  if (loading && !profile) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: gutter }}>
        <EmptyState
          icon={MapPin}
          title={error ? 'Nessuna connessione' : 'Nessun salone collegato'}
          body={error ?? "Il tuo accesso non è più collegato a un salone. Chiedi al salone un nuovo codice per l'app."}
          action={<Button title="Riprova" onPress={refresh} />}
        />
      </View>
    );
  }

  const [next, ...later] = upcoming;
  const lastVisit = past.find((a) => a.status === 'completed');
  const hours = openingLine(profile.operating_hours);
  const hasCover = !!profile.salon_cover_url;
  const services = catalog?.services ?? [];
  // Bookable services with a photo first: they make the best cards.
  const featured = [...services.filter((s) => s.bookable && s.image_url), ...services.filter((s) => !(s.bookable && s.image_url))].slice(0, 8);
  const products = (catalog?.products ?? []).slice(0, 8);
  const team = catalog?.operators ?? [];
  // Photo cards only when most services have a photo; otherwise compact cards, never a row of empty tiles.
  const photoRail = featured.filter((s) => s.image_url).length * 2 >= featured.length;
  const cardW = photoRail ? Math.min(168, (width - gutter * 2 - space[3]) / 2.2) : Math.min(200, (width - gutter * 2 - space[3]) / 1.8);
  const productW = Math.min(150, (width - gutter * 2 - space[3]) / 2.4);
  const onCover = hasCover ? colors.onScrim : colors.text;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: space[10] }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            await Promise.all([refresh(), reload()]);
            setRefreshing(false);
          }}
        />
      }
    >
      {/* Salon cover: the salon's own photo, with its name and today's hours on it. */}
      <View style={hasCover ? { height: HERO + insets.top } : { paddingTop: insets.top + space[4], paddingHorizontal: gutter }}>
        {hasCover && (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
            <ParallaxPhoto uri={profile.salon_cover_url} height={HERO + insets.top} scrollY={scrollY} alt={profile.salon_name}>
              <Scrim height="70%" />
            </ParallaxPhoto>
          </View>
        )}
        <Animated.View
          entering={fadeIn(120)}
          style={hasCover ? { position: 'absolute', left: gutter, right: gutter, bottom: space[10], gap: space[1] } : { gap: space[1] }}
        >
          <Pressable
            disabled={profiles.length < 2}
            accessibilityRole={profiles.length > 1 ? 'button' : undefined}
            accessibilityLabel={profiles.length > 1 ? `${profile.salon_name}. Cambia salone` : undefined}
            onPress={() => pickSalon(profiles.map((p) => ({ label: p.salon_name, onPress: () => selectSalon(p.salon_id) })), 'Quale salone?')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}
          >
            <Text variant="title" style={{ color: onCover }}>{profile.salon_name}</Text>
            {profiles.length > 1 && <ChevronDown size={18} color={onCover} />}
          </Pressable>
          {!!hours && <Text variant="bodySm" style={{ color: onCover, opacity: 0.85 }}>{hours}</Text>}
        </Animated.View>
      </View>

      {/* The content sheet slides over the cover. */}
      <View
        style={{
          backgroundColor: colors.bg,
          borderTopLeftRadius: hasCover ? radius['2xl'] : 0,
          borderTopRightRadius: hasCover ? radius['2xl'] : 0,
          marginTop: hasCover ? -space[6] : 0,
          paddingTop: space[6],
          paddingHorizontal: gutter,
          gap: space[8],
        }}
      >
        <Animated.View entering={enterUp(0, 80)} style={{ gap: space[4] }}>
          <Text variant="headline" accessibilityRole="header">{`Ciao${profile.first_name ? `, ${profile.first_name}` : ''}`}</Text>
          {next ? (
            <NextAppointmentCard a={next} />
          ) : (
            <EmptyState icon={CalendarPlus} title="Nessun appuntamento in programma" body={profile.can_book ? 'Scegli servizio, giorno e ora: ci vuole un minuto.' : undefined} />
          )}
          {later.length > 0 && (
            <Pressable onPress={() => router.navigate('/appuntamenti')} style={{ flexDirection: 'row', alignItems: 'center', gap: space[1], minHeight: 32 }}>
              <Text variant="bodySm" tone="secondary">{later.length === 1 ? 'Hai un altro appuntamento' : `Hai altri ${later.length} appuntamenti`}</Text>
              <ChevronRight size={16} color={colors.textSecondary} />
            </Pressable>
          )}
          {profile.can_book ? (
            <Button variant="primary" size="lg" icon={CalendarPlus} title="Prenota un appuntamento" onPress={() => router.push('/prenota')} />
          ) : (
            <Callout tone="info" icon={Phone}>
              {profile.booking_enabled
                ? "Per prenotare dall'app chiedi al salone di abilitarti. Intanto puoi chiamare."
                : 'Questo salone prende gli appuntamenti al telefono.'}
            </Callout>
          )}
        </Animated.View>

        {team.length > 0 && (
          <Animated.View entering={enterUp(1, 80)}>
          <Rail title="Il team" itemWidth={72}>
            {team.map((o) => (
              <View key={o.id} style={{ width: 72, alignItems: 'center', gap: space[2] }}>
                <Avatar uri={o.avatar_url} name={o.first_name} size={64} />
                <Text variant="label" numberOfLines={1}>{o.first_name}</Text>
              </View>
            ))}
          </Rail>
          </Animated.View>
        )}

        {featured.length > 0 && (
          <Animated.View entering={enterUp(2, 80)}>
          <Rail
            title="Servizi"
            itemWidth={cardW}
            action={<Text variant="label" tone="secondary" onPress={() => router.navigate('/listino')}>Vedi tutti</Text>}
          >
            {featured.map((s) => (
              <ServiceCard key={s.id} s={s} width={cardW} compact={!photoRail} onPress={() => router.push(`/servizio/${s.id}`)} />
            ))}
          </Rail>
          </Animated.View>
        )}

        {products.length > 0 && (
          <Animated.View entering={enterUp(3, 80)}>
          <Rail
            title="In vendita in salone"
            itemWidth={productW}
            action={<Text variant="label" tone="secondary" onPress={() => router.navigate({ pathname: '/listino', params: { tab: 'products' } })}>Vedi tutti</Text>}
          >
            {products.map((p) => (
              <ProductCard key={p.id} p={p} width={productW} onPress={() => router.push(`/prodotto/${p.id}`)} />
            ))}
          </Rail>
          </Animated.View>
        )}

        {lastVisit && (
          <View style={{ gap: space[3] }}>
            <Text variant="subtitle">Ultima visita</Text>
            <Card padded={false}>
              <Row
                leading={<Photo uri={lastVisit.services[0]?.image_url ?? lastVisit.products[0]?.image_url} monogram={serviceNames(lastVisit)} style={{ width: 48, height: 48 }} />}
                title={serviceNames(lastVisit)}
                detail={`${dayLabel(lastVisit.starts_at)} · ${time(lastVisit.starts_at)}`}
                onPress={() => router.push(`/appuntamento/${lastVisit.fiche_id}`)}
                trailing={<ChevronRight size={18} color={colors.textMuted} />}
                last
              />
            </Card>
          </View>
        )}

        <View style={{ gap: space[3] }}>
          <Text variant="subtitle">Come arrivare</Text>
          <Card padded={false}>
            {!!profile.salon_address && (
              <Row
                leading={<MapPin size={20} color={colors.textSecondary} />}
                title={profile.salon_address}
                detail={profile.salon_city}
                onPress={() => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent([profile.salon_name, profile.salon_address, profile.salon_city].filter(Boolean).join(', '))}`)}
                trailing={<ChevronRight size={18} color={colors.textMuted} />}
                last={!profile.salon_phone}
              />
            )}
            {!!profile.salon_phone && (
              <Row
                leading={<Phone size={20} color={colors.textSecondary} />}
                title={profile.salon_phone}
                detail="Chiama il salone"
                onPress={() => Linking.openURL(`tel:${profile.salon_phone!.replace(/\s/g, '')}`)}
                trailing={<ChevronRight size={18} color={colors.textMuted} />}
                last
              />
            )}
          </Card>
        </View>
      </View>
    </Animated.ScrollView>
      {/* Page-coloured bar behind the status bar, fading in as the cover scrolls away. */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.bg }, statusBackdrop]}
      />
    </View>
  );
}
