import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated from 'react-native-reanimated';
import { addDays, format, isAfter, isBefore, parseISO, startOfDay, startOfMonth } from 'date-fns';
import { it as itLocale } from 'date-fns/locale';
import { CalendarSearch, ChevronLeft, Clock3, Search, Store } from 'lucide-react-native';
import {
  ApiError,
  book,
  fetchClosures,
  fetchOperators,
  fetchSlots,
  type CatalogService,
  type Closure,
  type Operator,
  type Slot,
} from '@/lib/api';
import { useData } from '@/lib/data';
import { dayLabel, duration, money, time } from '@/lib/format';
import { Button, Callout, Card, Chip, EmptyState, Field, IconTile, Row, SectionTitle, Text } from '@/ui/kit';
import { Avatar, Photo, Scrim, ServiceRow } from '@/ui/media';
import { MonthCalendar, PersonCard, Stepper } from '@/ui/booking';
import { gutter, space, useTheme } from '@/theme';
import { enterUp, stepIn } from '@/theme/motion';

/**
 * Booking as one guided flow: Servizio → Con chi → Giorno → Ora → Riepilogo, with a
 * stepper on top that fills as the client goes. Picking a service or a person
 * moves on by itself, and so does a day or a time: the day from a month
 * calendar, then the time from that day's free slots. "Con chi" is left out when the salon doesn't let
 * clients choose, or only one person does the service.
 */

type StepId = 'servizio' | 'operatore' | 'giorno' | 'ora' | 'riepilogo';
const LABEL: Record<StepId, string> = { servizio: 'Servizio', operatore: 'Con chi', giorno: 'Giorno', ora: 'Ora', riepilogo: 'Riepilogo' };
const TITLE: Record<StepId, string> = { servizio: 'Cosa facciamo?', operatore: 'Con chi?', giorno: 'Che giorno?', ora: 'A che ora?', riepilogo: 'Tutto giusto?' };
const stepsFor = (withOperator: boolean): StepId[] =>
  withOperator ? ['servizio', 'operatore', 'giorno', 'ora', 'riepilogo'] : ['servizio', 'giorno', 'ora', 'riepilogo'];

/** The salon's own limit comes with the profile; this is the database's default. */
const DEFAULT_LEAD_DAYS = 60;
const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Prenota() {
  const params = useLocalSearchParams<{ service?: string; again?: string }>();
  const { profile, catalog, refresh } = useData();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const salonId = profile?.salon_id;

  const [services, setServices] = useState<CatalogService[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [step, setStep] = useState<StepId>('servizio');
  const [dir, setDir] = useState<1 | -1>(1);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [ops, setOps] = useState<{ sid: string; list: Operator[] } | null>(null);
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const [closures, setClosures] = useState<Closure[]>([]);
  const [pickedDay, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState<Date | null>(null);
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ key: string; slots: Slot[] | null; failed: boolean } | null>(null);
  const [picked, setSlot] = useState<{ key: string; slot: Slot } | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const service = services?.find((s) => s.id === serviceId) ?? null;
  const operators = ops && ops.sid === serviceId ? ops.list : null;
  const withOperator = (list: Operator[] | null) => !!profile?.allow_operator_choice && (list === null || list.length > 1);
  const steps = stepsFor(withOperator(operators));
  const index = steps.indexOf(step);

  // ─── Days ───────────────────────────────────────────────────────────────
  const first = useMemo(() => startOfDay(new Date()), []);
  const leadDays = profile?.max_lead_days ?? DEFAULT_LEAD_DAYS;
  const last = useMemo(() => addDays(first, leadDays), [first, leadDays]);
  const isOff = useMemo(() => {
    const hours = profile?.operating_hours;
    return (d: Date) => {
      if (isBefore(d, first) || isAfter(d, last)) return true;
      const key = iso(d);
      if (closures.some((c) => c.starts_on <= key && key <= c.ends_on)) return true;
      if (!Array.isArray(hours) || !hours.length) return false;
      const h = hours.find((x) => x.day === d.getDay());
      return !h || !h.isOpen;
    };
  }, [closures, profile?.operating_hours, first, last]);
  const firstOpen = (from: Date, to: Date) => {
    for (let d = from; !isAfter(d, to); d = addDays(d, 1)) if (!isOff(d)) return d;
    return null;
  };
  const day = pickedDay;
  const shownMonth = month ?? startOfMonth(day ? parseISO(day) : first);

  // ─── Loading ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!salonId) return;
    fetchClosures(salonId).then(setClosures).catch(() => setClosures([]));
    // Read afresh on a retry: the first answer was an error.
    catalog(salonId, attempt > 0).then((c) => {
      const bookable = c.services.filter((s) => s.bookable);
      setServices(bookable);
      // From a service page or "Prenota di nuovo": start past the service step.
      const preset = params.service ? bookable.find((s) => s.id === params.service) : params.again ? bookable.find((s) => s.name === params.again) : undefined;
      if (preset) {
        setServiceId(preset.id);
        fetchOperators(salonId, preset.id)
          .catch(() => [] as Operator[])
          .then((list) => {
            setOps({ sid: preset.id, list });
            setDir(1);
            setStep(stepsFor(withOperator(list))[1]);
          });
      }
    }).catch(() => setLoadFailed(true));
  }, [salonId, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = `${serviceId}|${day}|${operatorId ?? 'any'}|${nonce}`;
  const current = result?.key === key ? result : null;
  const slots = current?.slots ?? null;
  const failed = current?.failed ?? false;
  const slot = picked?.key === key ? picked.slot : null;

  useEffect(() => {
    if (!salonId || !serviceId || !day || (step !== 'ora' && step !== 'riepilogo')) return;
    let live = true;
    fetchSlots(salonId, serviceId, operatorId, day)
      .then((list) => {
        if (!live) return;
        // "Chiunque" returns one row per free operator: keep the first per time.
        const seen = new Set<string>();
        const now = Date.now();
        setResult({ key, failed: false, slots: list.filter((s) => new Date(s.start_at).getTime() > now && !seen.has(s.start_at) && seen.add(s.start_at)) });
      })
      .catch(() => live && setResult({ key, slots: null, failed: true }));
    return () => {
      live = false;
    };
  }, [salonId, serviceId, operatorId, day, key, step]);

  // ─── Moving between steps ───────────────────────────────────────────────
  function go(to: StepId, list = steps) {
    setDir(list.indexOf(to) >= list.indexOf(step) ? 1 : -1);
    setStep(to);
    setError(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  const back = () => index > 0 && go(steps[index - 1]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index === 0) return false;
      go(steps[index - 1]);
      return true;
    });
    return () => sub.remove();
  }); // re-bound every render: it reads the current step

  async function chooseService(s: CatalogService) {
    if (!salonId) return;
    setServiceId(s.id);
    setOperatorId(null);
    // A beat with the row marked, so the choice registers before the slide.
    const [list] = await Promise.all([fetchOperators(salonId, s.id).catch(() => [] as Operator[]), wait(180)]);
    setOps({ sid: s.id, list });
    const next = stepsFor(withOperator(list));
    go(next[1], next);
  }

  async function chooseOperator(id: string | null) {
    setOperatorId(id);
    await wait(180);
    go('giorno');
  }

  async function chooseDay(d: Date) {
    setDay(iso(d));
    await wait(180);
    go('ora');
  }

  async function chooseSlot(s: Slot) {
    setSlot({ key, slot: s });
    await wait(180);
    go('riepilogo');
  }

  async function confirm() {
    if (!profile || !slot || !serviceId) return;
    setSending(true);
    setError(null);
    try {
      const res = await book({ client_id: profile.client_id, service_id: serviceId, operator_id: slot.operator_id, start_at: slot.start_at, note: note.trim() || undefined });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refresh();
      router.replace({ pathname: '/prenota/fatto', params: { status: res.status, start: slot.start_at } });
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(e instanceof ApiError ? e.message : 'Qualcosa non ha funzionato. Riprova.');
    } finally {
      setSending(false);
    }
  }

  const slotTaken = !!error?.includes('orario');
  const opOf = (id: string | null | undefined) => operators?.find((o) => o.id === id) ?? null;

  // ─── Footer per step ────────────────────────────────────────────────────
  let footer: ReactNode = null;
  if (step === 'riepilogo') {
    footer = slotTaken ? (
      <Button
        variant="primary"
        size="lg"
        title="Scegli un altro orario"
        onPress={() => {
          setNonce((n) => n + 1);
          go('ora');
        }}
      />
    ) : (
      <Button variant="primary" size="lg" title="Conferma prenotazione" loading={sending} disabled={!slot} onPress={confirm} />
    );
  }

  if (!services && loadFailed) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}>
        <EmptyState
          icon={Store}
          title="Servizi non disponibili"
          body="Controlla la connessione e riprova."
          action={
            <Button
              title="Riprova"
              onPress={() => {
                setLoadFailed(false);
                setAttempt((n) => n + 1);
              }}
            />
          }
        />
      </View>
    );
  }
  if (!services) return <ActivityIndicator color={colors.textMuted} style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior="padding" keyboardVerticalOffset={100}>
      <Stack.Screen
        options={{
          title: 'Prenota',
          headerLeft:
            index > 0
              ? () => (
                  <Pressable accessibilityRole="button" accessibilityLabel="Indietro" hitSlop={10} onPress={back} style={{ padding: 4 }}>
                    <ChevronLeft size={24} color={colors.text} />
                  </Pressable>
                )
              : undefined,
        }}
      />
      <View style={{ paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[4], borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <Stepper steps={steps.map((s) => LABEL[s])} current={index} onStep={(i) => go(steps[i])} />
      </View>

      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: space[5], paddingBottom: footer ? space[6] : insets.bottom + space[10] }}
      >
        <Animated.View key={step} entering={stepIn(dir)} style={{ gap: space[6] }}>
          <Text variant="headline" accessibilityRole="header">{TITLE[step]}</Text>

          {step === 'servizio' && (
            <ServiceStep services={services} query={query} onQuery={setQuery} selected={serviceId} message={profile?.public_message} onPick={chooseService} />
          )}

          {step === 'operatore' && (
            <View style={{ gap: space[4] }}>
              {service && <ServiceSummary service={service} />}
              {!operators ? (
                <ActivityIndicator color={colors.textMuted} />
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
                  {[null, ...operators].map((o, i) => {
                    const w = Math.floor((width - gutter * 2 - space[3]) / 2);
                    return (
                      <Animated.View key={o?.id ?? 'any'} entering={enterUp(i)}>
                        <PersonCard
                          width={w}
                          anyone={!o}
                          name={o ? (o.first_name ?? 'Operatore') : 'Chiunque'}
                          detail={o ? undefined : 'Il primo libero'}
                          avatar={o?.avatar_url}
                          selected={operatorId === (o?.id ?? null)}
                          onPress={() => chooseOperator(o?.id ?? null)}
                        />
                      </Animated.View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {step === 'giorno' && (
            <View style={{ gap: space[4] }}>
              {service && <ServiceSummary service={service} />}
              <MonthCalendar
                month={shownMonth}
                first={first}
                last={last}
                selected={day ? parseISO(day) : null}
                isDisabled={isOff}
                onMonth={setMonth}
                onSelect={chooseDay}
              />
            </View>
          )}

          {step === 'ora' && day && (
            <View style={{ gap: space[6] }}>
              <Card padded={false}>
                <Row
                  leading={<DateBadge iso={parseISO(day).toISOString()} />}
                  title={dayLabel(parseISO(day))}
                  detail={service ? [service.name, duration(service.duration)].filter(Boolean).join(' · ') : null}
                  trailing={<EditLink label="Cambia" />}
                  onPress={() => go('giorno')}
                  last
                />
              </Card>
              <Slots
                dayLabelText={dayLabel(parseISO(day))}
                slots={slots}
                failed={failed}
                stateKey={key}
                selected={slot}
                onPick={chooseSlot}
                anyone={operatorId === null}
                onOtherDay={() => go('giorno')}
                onNextDay={() => {
                  const d = firstOpen(addDays(parseISO(day), 1), last);
                  if (d) {
                    setDay(iso(d));
                    setMonth(startOfMonth(d));
                  }
                }}
              />
            </View>
          )}

          {step === 'riepilogo' && service && slot && (
            <View style={{ gap: space[5] }}>
              <Card padded={false}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Servizio: ${service.name}. Modifica`} onPress={() => go('servizio')} style={{ height: 140 }}>
                  <Photo uri={service.image_url} rounded={0} fallback={Store} style={{ position: 'absolute', inset: 0 }} />
                  {!!service.image_url && <Scrim height="75%" />}
                  <View style={{ position: 'absolute', left: space[4], right: space[4], bottom: space[4] }}>
                    <Text variant="title" style={{ color: service.image_url ? colors.onScrim : colors.text }}>{service.name}</Text>
                    <Text variant="bodySm" numeric style={{ color: service.image_url ? colors.onScrim : colors.textSecondary, opacity: 0.85 }}>
                      {[profile?.salon_name, duration(service.duration), money(service.price)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                </Pressable>
                <Row
                  leading={<DateBadge iso={slot.start_at} />}
                  title={dayLabel(slot.start_at)}
                  detail="Giorno"
                  trailing={<EditLink />}
                  onPress={() => go('giorno')}
                />
                <Row
                  leading={<IconTile icon={Clock3} size={40} />}
                  title={`${time(slot.start_at)}${service.duration ? ` – ${time(new Date(new Date(slot.start_at).getTime() + service.duration * 60000).toISOString())}` : ''}`}
                  detail={service.duration ? duration(service.duration) : 'Ora'}
                  trailing={<EditLink />}
                  onPress={() => go('ora')}
                  last={!opOf(slot.operator_id)}
                />
                {!!opOf(slot.operator_id) && (
                  <Row
                    leading={<Avatar uri={opOf(slot.operator_id)?.avatar_url} name={opOf(slot.operator_id)?.first_name} size={40} />}
                    title={opOf(slot.operator_id)?.first_name ?? 'Operatore'}
                    detail={operatorId === null ? 'Il primo libero a quell’ora' : 'Ti segue'}
                    trailing={steps.includes('operatore') ? <EditLink /> : undefined}
                    onPress={steps.includes('operatore') ? () => go('operatore') : undefined}
                    last
                  />
                )}
              </Card>

              <Field
                label="Una nota per il salone (facoltativa)"
                value={note}
                onChangeText={setNote}
                placeholder="Es. vorrei anche sistemare la frangia"
                multiline
                maxLength={500}
                style={{ minHeight: 72, textAlignVertical: 'top' }}
              />

              {error ? (
                <Callout tone="danger">{error}</Callout>
              ) : (
                <Callout tone="info">{`Puoi annullare dall'app fino a ${profile?.cancel_window_hours ?? 24} ore prima. Il salone riceve subito la prenotazione.`}</Callout>
              )}
            </View>
          )}
        </Animated.View>
      </ScrollView>

      {footer && (
        <View style={{ paddingHorizontal: gutter, paddingTop: space[3], paddingBottom: insets.bottom + space[3], backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line }}>
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────

function ServiceStep({
  services,
  query,
  onQuery,
  selected,
  message,
  onPick,
}: {
  services: CatalogService[];
  query: string;
  onQuery: (q: string) => void;
  selected: string | null;
  message?: string | null;
  onPick: (s: CatalogService) => void;
}) {
  const { colors } = useTheme();
  const sections = useMemo(() => {
    const map = new Map<string, CatalogService[]>();
    for (const s of services) {
      if (query && !s.name.toLowerCase().includes(query.toLowerCase())) continue;
      const k = s.category ?? 'Altro';
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return [...map.entries()];
  }, [services, query]);
  return (
    <View style={{ gap: space[6], marginTop: -space[2] }}>
      {!!message && <Text variant="body" tone="secondary">{message}</Text>}
      {services.length > 8 && (
        <Field value={query} onChangeText={onQuery} placeholder="Cerca un servizio" leading={<Search size={18} color={colors.textMuted} />} accessibilityLabel="Cerca un servizio" />
      )}
      {sections.length === 0 && <EmptyState icon={Search} title={query ? 'Nessun risultato' : "Nessun servizio prenotabile dall'app"} />}
      {sections.map(([category, list]) => (
        <View key={category}>
          <SectionTitle>{category}</SectionTitle>
          <View style={{ marginHorizontal: -space[2] }}>
            {list.map((s, i) => (
              <Animated.View key={s.id} entering={enterUp(i)}>
                <ServiceRow s={s} selected={s.id === selected} onPress={() => onPick(s)} />
              </Animated.View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/** The chosen service, small, as context above the later steps. */
function ServiceSummary({ service }: { service: CatalogService }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: -space[2] }}>
      <Photo uri={service.image_url} monogram={service.name} style={{ width: 44, height: 44 }} rounded={12} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyMedium" numberOfLines={1}>{service.name}</Text>
        <Text variant="bodySm" tone="secondary" numeric>{[duration(service.duration), money(service.price)].filter(Boolean).join(' · ')}</Text>
      </View>
    </View>
  );
}

function Slots({
  dayLabelText,
  slots,
  failed,
  stateKey,
  selected,
  onPick,
  anyone,
  onNextDay,
  onOtherDay,
}: {
  dayLabelText: string;
  slots: Slot[] | null;
  failed: boolean;
  stateKey: string;
  selected: Slot | null;
  onPick: (s: Slot) => void;
  anyone: boolean;
  onNextDay: () => void;
  onOtherDay: () => void;
}) {
  const { colors } = useTheme();
  // Four equal columns: every time chip has the same width, last row included.
  const slotW = Math.floor((useWindowDimensions().width - gutter * 2 - space[2] * 3) / 4);
  if (failed) return <EmptyState icon={CalendarSearch} title="Orari non disponibili" body="Controlla la connessione e riprova." />;
  if (!slots) return <ActivityIndicator color={colors.textMuted} style={{ marginTop: space[4] }} />;
  if (!slots.length)
    return (
      <EmptyState
        icon={CalendarSearch}
        title="Nessun orario libero"
        body={`${dayLabelText} è tutto pieno. Prova un altro giorno${anyone ? '' : ' o scegli «Chiunque»'}.`}
        action={
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button title="Altro giorno" onPress={onOtherDay} />
            <Button title="Giorno successivo" onPress={onNextDay} />
          </View>
        }
      />
    );
  const groups: [string, Slot[]][] = [
    ['Mattina', slots.filter((s) => new Date(s.start_at).getHours() < 13)],
    ['Pomeriggio', slots.filter((s) => new Date(s.start_at).getHours() >= 13)],
  ];
  return (
    <View style={{ gap: space[5] }}>
      {groups.map(([label, list]) =>
        list.length ? (
          <View key={label}>
            <SectionTitle>{label}</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
              {list.map((s, i) => (
                <Animated.View key={`${stateKey}-${s.start_at}`} entering={enterUp(i)} style={{ width: slotW }}>
                  <Chip label={time(s.start_at)} selected={selected?.start_at === s.start_at} onPress={() => onPick(s)} />
                </Animated.View>
              ))}
            </View>
          </View>
        ) : null,
      )}
    </View>
  );
}

/** A tear-off calendar leaf: month on top, day number large. */
function DateBadge({ iso: at }: { iso: string }) {
  const { colors } = useTheme();
  const d = new Date(at);
  return (
    <View style={{ width: 40, height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', alignItems: 'center', backgroundColor: colors.bg }}>
      <View style={{ alignSelf: 'stretch', backgroundColor: colors.accent, alignItems: 'center', paddingVertical: 1 }}>
        <Text variant="caption" style={{ color: colors.textOnAccent, fontSize: 9, lineHeight: 12 }}>{format(d, 'MMM', { locale: itLocale }).toUpperCase()}</Text>
      </View>
      <Text numeric style={{ fontSize: 17, lineHeight: 26 }}>{format(d, 'd')}</Text>
    </View>
  );
}

function EditLink({ label = 'Modifica' }: { label?: string }) {
  return <Text variant="label" tone="accent">{label}</Text>;
}
