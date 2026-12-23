import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { Clock3, LogOut, MapPin, Phone, ShieldCheck, Store, Trash2 } from 'lucide-react-native';
import { deleteAccount, ApiError } from '@/lib/api';
import { signOut } from '@/lib/auth';
import { features } from '@/lib/features';
import { useData } from '@/lib/data';
import { phone, weekHours } from '@/lib/format';
import { Screen } from '@/ui/Screen';
import { Card, IconTile, Row, SectionTitle, Text } from '@/ui/kit';
import { radius, space, useTheme } from '@/theme';

export default function Profilo() {
  const { profile, profiles, loading, error, refresh, selectSalon } = useData();
  const { colors } = useTheme();
  const [deleting, setDeleting] = useState(false);

  function confirmSignOut() {
    Alert.alert(
      'Vuoi uscire?',
      features.phoneLogin
        ? 'Per rientrare ti basta il tuo numero: ti mandiamo un codice su WhatsApp.'
        : 'Per rientrare ti serve un nuovo codice dal salone: chiedilo alla cassa o con un messaggio.',
      [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Esci', style: 'destructive', onPress: () => signOut() },
    ]);
  }

  function confirmDelete() {
    Alert.alert(
      "Eliminare l'account?",
      "Non potrai più entrare nell'app. Il salone conserva lo storico delle tue visite: per cancellarlo chiedilo direttamente al salone.",
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount();
              await signOut();
            } catch (e) {
              Alert.alert('Non è stato possibile', e instanceof ApiError ? e.message : 'Riprova tra poco.');
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }

  const account = (
    <View>
      <SectionTitle>Account</SectionTitle>
      <Card padded={false}>
        <Row leading={<IconTile icon={ShieldCheck} size={36} />} title="Privacy" detail="Come trattiamo i tuoi dati" onPress={() => Linking.openURL('https://lume.app/privacy')} />
        <Row leading={<IconTile icon={LogOut} size={36} />} title="Esci" onPress={confirmSignOut} />
        <Row
          leading={<IconTile icon={Trash2} size={36} />}
          title={deleting ? 'Eliminazione…' : "Elimina l'account"}
          titleTone="danger"
          onPress={deleting ? undefined : confirmDelete}
          last
        />
      </Card>
    </View>
  );

  if (!profile) {
    if (loading) return <Screen title="Profilo"><Text tone="secondary">Caricamento…</Text></Screen>;
    // No salon left (the client was archived) or no connection: leaving and deleting the account stay possible.
    return (
      <Screen title="Profilo" onRefresh={refresh}>
        <Text tone="secondary">{error ?? "Il tuo accesso non è più collegato a un salone. Chiedi al salone un nuovo codice per l'app."}</Text>
        {account}
      </Screen>
    );
  }

  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ');
  const initials = [profile.first_name, profile.last_name].map((s) => s?.[0] ?? '').join('').toUpperCase() || '?';
  const phoneLine = phone(profile.phone_prefix, profile.phone_number);

  return (
    <Screen title="Profilo">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
        <View style={{ width: 64, height: 64, borderRadius: radius.full, backgroundColor: colors.active, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="title">{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title">{name || 'Cliente'}</Text>
          {!!phoneLine && <Text variant="body" tone="secondary" numeric>{phoneLine}</Text>}
        </View>
      </View>
      <Text variant="bodySm" tone="muted" style={{ marginTop: -space[3] }}>
        Per cambiare nome o numero chiedi al salone: i tuoi dati sono nella loro scheda cliente.
      </Text>

      {profiles.length > 1 && (
        <View>
          <SectionTitle>I tuoi saloni</SectionTitle>
          <Card padded={false}>
            {profiles.map((p, i) => (
              <Row
                key={p.salon_id}
                leading={<IconTile icon={Store} size={36} />}
                title={p.salon_name}
                detail={p.salon_id === profile.salon_id ? 'Quello che stai guardando' : p.salon_city}
                onPress={() => selectSalon(p.salon_id)}
                last={i === profiles.length - 1}
              />
            ))}
          </Card>
        </View>
      )}

      <View>
        <SectionTitle>{profile.salon_name}</SectionTitle>
        <Card padded={false}>
          {!!profile.salon_address && (
            <Row
              leading={<IconTile icon={MapPin} size={36} />}
              title={profile.salon_address}
              detail={profile.salon_city}
              onPress={() => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent([profile.salon_name, profile.salon_address, profile.salon_city].filter(Boolean).join(', '))}`)}
            />
          )}
          {!!profile.salon_phone && (
            <Row leading={<IconTile icon={Phone} size={36} />} title={profile.salon_phone} detail="Chiama il salone" onPress={() => Linking.openURL(`tel:${profile.salon_phone!.replace(/\s/g, '')}`)} />
          )}
          <View style={{ padding: space[4], gap: space[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginBottom: space[1] }}>
              <Clock3 size={16} color={colors.textMuted} />
              <Text variant="label" tone="secondary">Orari</Text>
            </View>
            {weekHours(profile.operating_hours).map((h) => (
              <View key={h.day} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[3] }}>
                <Text variant="bodySm" tone="secondary">{h.day}</Text>
                <Text variant="bodySm" numeric tone={h.text === 'Chiuso' ? 'muted' : 'default'} style={{ textAlign: 'right', flexShrink: 1 }}>{h.text}</Text>
              </View>
            ))}
          </View>
        </Card>
      </View>

      {account}

      <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
        Lume {Constants.expoConfig?.version ?? ''}
      </Text>
    </Screen>
  );
}
