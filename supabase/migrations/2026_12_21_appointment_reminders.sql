-- Appointment reminders, by WhatsApp or email (docs/plans/whatsapp-reminders.md).
--
-- fiches
--   reminder_token        token of the "Disdici" link in the reminder. Separate
--                         from cancel_token (the online-booking link): from the
--                         reminder the client may cancel up to the start of the
--                         appointment, while the online-booking link keeps the
--                         salon's cancel window. A separate token keeps that
--                         rule out of the URL, where anyone could edit it.
--   reminder_sent_at      set when the cron claims the fiche (before sending),
--                         so overlapping runs never send twice
--   reminder_channel      whatsapp | email | none (nothing to send it to)
--   reminder_status       sent | delivered | read | failed
--   reminder_message_id   WhatsApp wamid or Resend id, to match status webhooks
--   reminder_error        last failure, for support
--   client_confirmed_at   the client tapped "Confermo" in the WhatsApp reminder
--
-- clients
--   whatsapp_opt_in, whatsapp_opt_in_at, whatsapp_opt_in_source: consent to
--   receive the salon's reminders on WhatsApp (Meta requires an opt-in that
--   names the business). Source: scheda | prenotazione_online | app.
--
-- get_booking_by_token and cancel_online_booking_by_token accept either token;
-- with the reminder token the cancel window is 0 hours.

alter table public.fiches
  add column if not exists reminder_token text,
  add column if not exists reminder_sent_at timestamptz,
  add column if not exists reminder_channel text check (reminder_channel in ('whatsapp', 'email', 'none')),
  add column if not exists reminder_status text check (reminder_status in ('sent', 'delivered', 'read', 'failed')),
  add column if not exists reminder_message_id text,
  add column if not exists reminder_error text,
  add column if not exists client_confirmed_at timestamptz;

create unique index if not exists fiches_reminder_token_unique
  on public.fiches (reminder_token) where reminder_token is not null;
create index if not exists fiches_reminder_message_id_idx
  on public.fiches (reminder_message_id) where reminder_message_id is not null;
create index if not exists fiches_reminder_due_idx
  on public.fiches (datetime) where status = 'created' and reminder_sent_at is null;

alter table public.clients
  add column if not exists whatsapp_opt_in boolean not null default false,
  add column if not exists whatsapp_opt_in_at timestamptz,
  add column if not exists whatsapp_opt_in_source text
    check (whatsapp_opt_in_source in ('scheda', 'prenotazione_online', 'app'));

comment on column public.clients.whatsapp_opt_in is
  'Consent to receive appointment reminders from the salon on WhatsApp, sent through Lume.';

create or replace function public.get_booking_by_token(p_token text)
returns table(
  fiche_id uuid, status text, start_at timestamptz, end_at timestamptz, service_name text,
  operator_first text, operator_last text, salon_id uuid, salon_name text, salon_slug text,
  salon_brand_color text, salon_logo_url text, salon_address text, salon_city text,
  salon_cap text, salon_province text, salon_phone text, client_first text, client_email text,
  cancel_window_hours integer, can_cancel_now boolean
)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  with b as (
    select
      f.id, f.status, fs.start_time, fs.end_time, fs.name,
      op."firstName" as op_first, op."lastName" as op_last,
      s.id as s_id, s.name as s_name, s.slug, s.brand_color, s.logo_url, s.address,
      s.city, s.cap, s.province, s.phone,
      c."firstName" as c_first, c.email as c_email,
      case when f.reminder_token = p_token then 0
           else coalesce((s.booking_config->>'cancel_window_hours')::int, 24) end as window_hrs
    from public.fiches f
    join public.fiche_services fs on fs.fiche_id = f.id
    join public.salons s on s.id = f.salon_id
    left join public.operators op on op.id = fs.operator_id
    left join public.clients c on c.id = f.client_id
    where f.cancel_token = p_token or f.reminder_token = p_token
    order by fs.start_time asc
    limit 1
  )
  select
    id, status, start_time, end_time, name, op_first, op_last, s_id, s_name, slug,
    brand_color, logo_url, address, city, cap, province, phone, c_first, c_email,
    window_hrs,
    (status in ('created', 'pending_approval') and start_time - make_interval(hours => window_hrs) > now())
  from b;
$function$;

create or replace function public.cancel_online_booking_by_token(p_token text)
returns table(
  fiche_id uuid, salon_id uuid, operator_id uuid, service_name text, start_at timestamptz,
  client_first text, client_last text, client_email text
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_fiche       record;
  v_now         timestamptz := now();
begin
  select
    f.id, f.salon_id, f.status, fs.start_time, fs.operator_id, fs.name,
    c."firstName" as cfirst, c."lastName" as clast, c.email as cemail,
    (f.reminder_token = p_token) as via_reminder,
    case when f.reminder_token = p_token then 0
         else coalesce((s.booking_config->>'cancel_window_hours')::int, 24) end as window_hrs
  into v_fiche
  from public.fiches f
  join public.fiche_services fs on fs.fiche_id = f.id
  join public.salons s on s.id = f.salon_id
  left join public.clients c on c.id = f.client_id
  where f.cancel_token = p_token or f.reminder_token = p_token
  order by fs.start_time asc
  limit 1
  for update of f;

  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if v_fiche.status = 'cancelled' then
    raise exception 'already_cancelled' using errcode = 'P0001';
  end if;

  if v_fiche.status not in ('created', 'pending_approval') then
    raise exception 'not_cancellable' using errcode = 'P0001';
  end if;

  if v_fiche.start_time - make_interval(hours => v_fiche.window_hrs) <= v_now then
    raise exception 'cancel_window_passed' using errcode = 'P0001';
  end if;

  update public.fiches
    set status = 'cancelled'
    where id = v_fiche.id;

  insert into public.fiche_edits (salon_id, fiche_id, edited_by, changes, reason)
  values (
    v_fiche.salon_id,
    v_fiche.id,
    null,
    jsonb_build_object(
      'status', jsonb_build_object('old', v_fiche.status, 'new', 'cancelled')
    ),
    case when v_fiche.via_reminder then 'client_cancel_reminder' else 'client_cancel_online' end
  );

  fiche_id     := v_fiche.id;
  salon_id     := v_fiche.salon_id;
  operator_id  := v_fiche.operator_id;
  service_name := v_fiche.name;
  start_at     := v_fiche.start_time;
  client_first := v_fiche.cfirst;
  client_last  := v_fiche.clast;
  client_email := v_fiche.cemail;
  return next;
end;
$function$;
