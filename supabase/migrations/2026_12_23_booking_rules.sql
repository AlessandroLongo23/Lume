-- Web and app booking rules (report section 5).
-- Run after 2026_11_18_client_app.sql and the November salon media migration:
-- it redefines functions created there.
--
-- * A booking is accepted only for a slot get_available_slots offers, so past
--   times, closures, opening hours, notice and other salons' operators are out.
-- * What the visitor typed is kept on the fiche. The cancel page and the emails
--   use it, never the client card their phone number happened to match.
-- * "Solo clienti esistenti" is enforced.
-- * A salon that cannot open Lume (expired trial or subscription) takes no
--   online bookings.
-- * Client phone numbers are stored as digits, so they match what people type.
-- * rate_limits backs the limits on public endpoints.

-- ── Can this salon take bookings? ───────────────────────────────────────────
-- Same rule as /api/subscription: active, a referral credit still running, or
-- a trial with time left.
create or replace function public.salon_takes_bookings(p_salon_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1 from public.salons s
    where s.id = p_salon_id
      and s.booking_enabled
      and (
        s.subscription_status = 'active'
        or (s.subscription_status = 'trialing'
            and (s.trial_ends_at > now() or s.referral_extension_until > now()))
      )
  );
$$;
revoke execute on function public.salon_takes_bookings(uuid) from public, anon, authenticated;
grant execute on function public.salon_takes_bookings(uuid) to service_role;

-- ── Phone numbers as digits ─────────────────────────────────────────────────
create or replace function public.phone_digits(p_number text, p_prefix text default null)
returns text
language sql
immutable
set search_path = ''
as $$
  -- A number carrying its own "+39" loses it when the prefix column says the same.
  select nullif(
    case
      when btrim(p_number) like '+%'
           and coalesce(regexp_replace(p_prefix, '\D', '', 'g'), '') <> ''
           and regexp_replace(p_number, '\D', '', 'g') like regexp_replace(p_prefix, '\D', '', 'g') || '%'
        then substr(regexp_replace(p_number, '\D', '', 'g'), length(regexp_replace(p_prefix, '\D', '', 'g')) + 1)
      else regexp_replace(p_number, '\D', '', 'g')
    end, '');
$$;

create or replace function public.normalize_client_phone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new."phoneNumber" := public.phone_digits(new."phoneNumber", new."phonePrefix");
  return new;
end;
$$;
revoke execute on function public.normalize_client_phone() from public, anon, authenticated;

drop trigger if exists trg_normalize_client_phone on public.clients;
create trigger trg_normalize_client_phone
  before insert or update of "phoneNumber" on public.clients
  for each row execute function public.normalize_client_phone();

update public.clients
   set "phoneNumber" = public.phone_digits("phoneNumber", "phonePrefix")
 where "phoneNumber" is distinct from public.phone_digits("phoneNumber", "phonePrefix");

create index if not exists clients_salon_phone_idx on public.clients (salon_id, "phoneNumber");

-- ── What the visitor typed ──────────────────────────────────────────────────
alter table public.fiches add column if not exists booking_contact jsonb;
comment on column public.fiches.booking_contact is
  'Contact typed in the web booking form: {first_name, last_name, email, phone_prefix, phone}. Null for bookings made by staff or in the app.';

-- ── Which client card does a contact belong to? ─────────────────────────────
create or replace function public.match_booking_client(
  p_salon_id uuid, p_phone_prefix text, p_phone text, p_email text, p_only_enabled boolean default false)
returns uuid
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select c.id
  from public.clients c
  where c.salon_id = p_salon_id
    and c.archived_at is null
    and (not p_only_enabled or c.can_book_online)
    and (
      (c."phoneNumber" = public.phone_digits(p_phone, p_phone_prefix)
       and (public.phone_digits(p_phone_prefix) is null
            or public.phone_digits(c."phonePrefix") is null
            or public.phone_digits(c."phonePrefix") = public.phone_digits(p_phone_prefix)))
      or (nullif(btrim(p_email), '') is not null and lower(c.email) = lower(btrim(p_email)))
    )
  -- A phone match beats an email match; among equals, the oldest card.
  order by (c."phoneNumber" = public.phone_digits(p_phone, p_phone_prefix)) desc nulls last, c.created_at
  limit 1;
$$;
revoke execute on function public.match_booking_client(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.match_booking_client(uuid, text, text, text, boolean) to service_role;

create or replace function public.is_client_allowed_to_book(p_salon_id uuid, p_phone text, p_email text)
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select public.salon_takes_bookings(p_salon_id) and coalesce((
    select case coalesce(s.booking_config->>'access_mode', 'public')
      when 'selected'     then public.match_booking_client(s.id, null, p_phone, p_email, true)  is not null
      when 'clients_only' then public.match_booking_client(s.id, null, p_phone, p_email, false) is not null
      else true
    end
    from public.salons s where s.id = p_salon_id
  ), false);
$$;

-- ── Slots: Rome's date, and only for salons that take bookings ──────────────
CREATE OR REPLACE FUNCTION public.get_available_slots(p_salon_id uuid, p_service_id uuid, p_operator_id uuid, p_day date)
 RETURNS TABLE(start_at timestamp with time zone, end_at timestamp with time zone, operator_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_salon          record;
  v_service        record;
  v_config         jsonb;
  v_buffer_min     int;
  v_granularity    int;
  v_min_lead_min   int;
  v_max_lead_days  int;
  v_earliest       timestamptz;
  v_latest_day     date;
  v_dow            int;
  v_today          date := (now() at time zone 'Europe/Rome')::date;

  v_op             record;
  v_schedule       jsonb;
  v_day_entry      jsonb;
  v_shift          jsonb;
  v_shift_start    time;
  v_shift_end      time;
  v_shift_end_ts   timestamptz;
  v_slot_start     timestamptz;
  v_slot_end       timestamptz;
  v_duration_int   interval;
  v_buffer_int     interval;
begin
  select id, operating_hours, slot_granularity_min, booking_config
  into v_salon
  from public.salons
  where id = p_salon_id and public.salon_takes_bookings(id);

  if not found then return; end if;

  v_config        := coalesce(v_salon.booking_config, '{}'::jsonb);
  v_buffer_min    := coalesce((v_config->>'buffer_between_minutes')::int, 0);
  v_granularity   := coalesce(v_salon.slot_granularity_min, 15);
  v_min_lead_min  := coalesce((v_config->>'min_lead_minutes')::int, 120);
  v_max_lead_days := coalesce((v_config->>'max_lead_days')::int, 60);

  v_earliest   := now() + make_interval(mins => v_min_lead_min);
  v_latest_day := v_today + v_max_lead_days;

  if p_day < v_today or p_day > v_latest_day then return; end if;

  select sv.id, sv.duration, sv.salon_id
  into v_service
  from public.services sv
  where sv.id = p_service_id
    and sv.salon_id = p_salon_id
    and sv.bookable_online = true
    and sv.archived_at is null;

  if not found then return; end if;

  v_duration_int := make_interval(mins => v_service.duration::int);
  v_buffer_int   := make_interval(mins => v_buffer_min);

  if exists (
    select 1 from public.salon_closures
    where salon_id = p_salon_id
      and p_day between starts_on and ends_on
  ) then return; end if;

  v_dow := extract(dow from p_day)::int;

  for v_op in
    select o.id as op_id, o.working_hours
    from public.operators o
    where o.salon_id = p_salon_id
      and o.archived_at is null
      and (p_operator_id is null or o.id = p_operator_id)
      and (
        not exists (
          select 1 from public.operator_services os
          where os.service_id = p_service_id
            and os.salon_id = p_salon_id
        )
        or exists (
          select 1 from public.operator_services os
          where os.service_id = p_service_id
            and os.operator_id = o.id
        )
      )
  loop
    if v_op.working_hours is not null and jsonb_typeof(v_op.working_hours) = 'array'
       and jsonb_array_length(v_op.working_hours) > 0 then
      v_schedule := v_op.working_hours;
    else
      v_schedule := v_salon.operating_hours;
    end if;

    v_day_entry := null;
    select value into v_day_entry
    from jsonb_array_elements(v_schedule)
    where (value->>'day')::int = v_dow
    limit 1;

    if v_day_entry is null then continue; end if;
    if coalesce((v_day_entry->>'isOpen')::boolean, false) is not true then continue; end if;

    for v_shift in
      select value from jsonb_array_elements(v_day_entry->'shifts')
    loop
      v_shift_start  := (v_shift->>'start')::time;
      v_shift_end    := (v_shift->>'end')::time;
      v_shift_end_ts := (p_day::timestamp + v_shift_end) at time zone 'Europe/Rome';

      v_slot_start := (p_day::timestamp + v_shift_start) at time zone 'Europe/Rome';

      while v_slot_start + v_duration_int <= v_shift_end_ts loop
        v_slot_end := v_slot_start + v_duration_int;

        if v_slot_start < v_earliest then
          v_slot_start := v_slot_start + make_interval(mins => v_granularity);
          continue;
        end if;

        if exists (
          select 1
          from public.operator_unavailabilities ou
          where ou.operator_id = v_op.op_id
            and ou.start_at < v_slot_end + v_buffer_int
            and ou.end_at   > v_slot_start - v_buffer_int
        ) then
          v_slot_start := v_slot_start + make_interval(mins => v_granularity);
          continue;
        end if;

        if exists (
          select 1
          from public.fiche_services fs
          join public.fiches f on f.id = fs.fiche_id
          where fs.operator_id = v_op.op_id
            and coalesce(f.status, '') <> 'cancelled'
            and fs.start_time < v_slot_end + v_buffer_int
            and fs.end_time   > v_slot_start - v_buffer_int
        ) then
          v_slot_start := v_slot_start + make_interval(mins => v_granularity);
          continue;
        end if;

        start_at    := v_slot_start;
        end_at      := v_slot_end;
        operator_id := v_op.op_id;
        return next;

        v_slot_start := v_slot_start + make_interval(mins => v_granularity);
      end loop;
    end loop;
  end loop;

  return;
end;
$function$;

-- ── Web booking ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_online_booking(p_salon_id uuid, p_service_id uuid, p_operator_id uuid, p_start_at timestamp with time zone, p_client_first text, p_client_last text, p_client_phone_prefix text, p_client_phone text, p_client_email text, p_note text)
 RETURNS TABLE(fiche_id uuid, status text, cancel_token text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_salon       record;
  v_service     record;
  v_config      jsonb;
  v_mode        text;
  v_end_at      timestamptz;
  v_status      text;
  v_client_id   uuid;
  v_fiche_id    uuid;
  v_token       text;
  v_lock_key    bigint;
begin
  select id, booking_config, booking_enabled
  into v_salon
  from public.salons
  where id = p_salon_id;

  if not found or not public.salon_takes_bookings(p_salon_id) then
    raise exception 'booking_not_enabled' using errcode = 'P0001';
  end if;

  v_config := coalesce(v_salon.booking_config, '{}'::jsonb);

  select sv.id, sv.duration, sv.salon_id, sv.price, sv.name
  into v_service
  from public.services sv
  where sv.id = p_service_id
    and sv.salon_id = p_salon_id
    and sv.bookable_online = true
    and sv.archived_at is null;

  if not found then
    raise exception 'service_not_bookable' using errcode = 'P0001';
  end if;

  v_end_at := p_start_at + make_interval(mins => v_service.duration::int);

  v_mode := coalesce(v_config->>'access_mode', 'public');
  v_client_id := public.match_booking_client(
    p_salon_id, p_client_phone_prefix, p_client_phone, p_client_email, v_mode = 'selected');
  if v_client_id is null and v_mode in ('selected', 'clients_only') then
    raise exception 'client_not_whitelisted' using errcode = 'P0001';
  end if;

  v_lock_key := hashtextextended(p_salon_id::text || '|' || coalesce(p_operator_id::text, 'any'), 0);
  perform pg_advisory_xact_lock(v_lock_key);

  -- One rule for what is free: the list the booking page shows. Read after the
  -- lock, so it includes a booking that has just taken the slot. It also limits
  -- the operator to this salon.
  if not exists (
    select 1
    from public.get_available_slots(
      p_salon_id, p_service_id, p_operator_id, (p_start_at at time zone 'Europe/Rome')::date) g
    where g.start_at = p_start_at and g.operator_id = p_operator_id
  ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  if v_client_id is null then
    insert into public.clients (
      salon_id, "firstName", "lastName", email,
      "phonePrefix", "phoneNumber", can_book_online
    )
    values (
      p_salon_id, p_client_first, p_client_last,
      nullif(p_client_email, ''),
      nullif(p_client_phone_prefix, ''),
      nullif(p_client_phone, ''),
      true
    )
    returning id into v_client_id;
  end if;

  v_status := case
    when coalesce((v_config->>'require_approval')::boolean, false) then 'pending_approval'
    else 'created'
  end;

  v_token := encode(gen_random_bytes(16), 'hex');

  insert into public.fiches (
    salon_id, client_id, datetime, status, note, booking_source, cancel_token, booking_contact
  )
  values (
    p_salon_id, v_client_id, p_start_at, v_status, nullif(p_note, ''), 'online', v_token,
    jsonb_build_object(
      'first_name', p_client_first, 'last_name', p_client_last, 'email', nullif(btrim(p_client_email), ''),
      'phone_prefix', nullif(p_client_phone_prefix, ''), 'phone', public.phone_digits(p_client_phone, p_client_phone_prefix))
  )
  returning id into v_fiche_id;

  insert into public.fiche_services (
    fiche_id, salon_id, operator_id, service_id, name,
    start_time, end_time, duration, list_price, final_price
  )
  values (
    v_fiche_id, p_salon_id, p_operator_id, p_service_id, v_service.name,
    p_start_at, v_end_at, v_service.duration::int,
    coalesce(v_service.price, 0), coalesce(v_service.price, 0)
  );

  fiche_id     := v_fiche_id;
  status       := v_status;
  cancel_token := v_token;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_booking_by_token(p_token text)
 RETURNS TABLE(fiche_id uuid, status text, start_at timestamp with time zone, end_at timestamp with time zone, service_name text, operator_first text, operator_last text, salon_id uuid, salon_name text, salon_slug text, salon_brand_color text, salon_logo_url text, salon_address text, salon_city text, salon_cap text, salon_province text, salon_phone text, client_first text, client_email text, cancel_window_hours integer, can_cancel_now boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with b as (
    select
      f.id, f.status, fs.start_time, fs.end_time, fs.name,
      op."firstName" as op_first, op."lastName" as op_last,
      s.id as s_id, s.name as s_name, s.slug, s.brand_color, s.logo_url, s.address,
      s.city, s.cap, s.province, s.phone,
      -- The web link shows what the visitor typed. Only the reminder link, sent
      -- to the client's own phone, may fall back to the card.
      case when f.booking_contact is not null then f.booking_contact->>'first_name'
           when f.reminder_token = p_token then c."firstName" end as c_first,
      case when f.booking_contact is not null then f.booking_contact->>'email'
           when f.reminder_token = p_token then c.email end as c_email,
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

CREATE OR REPLACE FUNCTION public.cancel_online_booking_by_token(p_token text)
 RETURNS TABLE(fiche_id uuid, salon_id uuid, operator_id uuid, service_name text, start_at timestamp with time zone, client_first text, client_last text, client_email text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_fiche       record;
  v_now         timestamptz := now();
begin
  select
    f.id, f.salon_id, f.status, fs.start_time, fs.operator_id, fs.name,
    case when f.booking_contact is not null then f.booking_contact->>'first_name' else c."firstName" end as cfirst,
    case when f.booking_contact is not null then f.booking_contact->>'last_name'  else c."lastName"  end as clast,
    case when f.booking_contact is not null then f.booking_contact->>'email'      else c.email       end as cemail,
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

CREATE OR REPLACE FUNCTION public.get_salon_by_slug(p_slug text)
 RETURNS TABLE(id uuid, name text, address text, city text, cap text, province text, phone text, public_email text, logo_url text, favicon_url text, brand_color text, operating_hours jsonb, slot_granularity_min integer, booking_config jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    s.id, s.name, s.address, s.city, s.cap, s.province,
    s.phone, s.public_email, s.logo_url, s.favicon_url, s.brand_color,
    s.operating_hours, s.slot_granularity_min, s.booking_config
  from public.salons s
  where s.slug = lower(p_slug)
    and public.salon_takes_bookings(s.id);
$function$;

CREATE OR REPLACE FUNCTION public.get_bookable_services(p_salon_id uuid)
 RETURNS TABLE(id uuid, name text, duration bigint, price double precision, description text, category_id uuid, image_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    sv.id, sv.name, sv.duration, sv.price, sv.description,
    sv.category_id, sv."imageUrl" as image_url
  from public.services sv
  join public.salons s on s.id = sv.salon_id
  where sv.salon_id = p_salon_id
    and sv.bookable_online = true
    and sv.archived_at is null
    and public.salon_takes_bookings(s.id)
  order by sv.name nulls last;
$function$;

CREATE OR REPLACE FUNCTION public.get_bookable_operators(p_salon_id uuid, p_service_id uuid)
 RETURNS TABLE(id uuid, first_name text, last_name text, avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.id, o."firstName", o."lastName", o.avatar_url
  from public.operators o
  join public.salons s on s.id = o.salon_id
  where o.salon_id = p_salon_id
    and o.archived_at is null
    and public.salon_takes_bookings(s.id)
    and exists (
      select 1 from public.services sv
      where sv.id = p_service_id
        and sv.salon_id = p_salon_id
        and sv.bookable_online = true
        and sv.archived_at is null
    )
    and (
      not exists (
        select 1 from public.operator_services os
        where os.service_id = p_service_id
          and os.salon_id = p_salon_id
      )
      or exists (
        select 1 from public.operator_services os
        where os.service_id = p_service_id
          and os.operator_id = o.id
      )
    )
  order by o."firstName", o."lastName";
$function$;

CREATE OR REPLACE FUNCTION public.get_public_closures(p_salon_id uuid)
 RETURNS TABLE(starts_on date, ends_on date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select c.starts_on, c.ends_on
  from public.salon_closures c
  join public.salons s on s.id = c.salon_id
  where c.salon_id = p_salon_id
    and public.salon_takes_bookings(s.id)
    and c.ends_on >= (now() at time zone 'Europe/Rome')::date
  order by c.starts_on;
$function$;

-- ── Client app ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.client_app_book(p_client_id uuid, p_service_id uuid, p_operator_id uuid, p_start_at timestamp with time zone, p_note text)
 RETURNS TABLE(fiche_id uuid, status text, salon_id uuid, service_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_client  record;
  v_service record;
  v_config  jsonb;
  v_buffer  interval;
  v_end_at  timestamptz;
  v_status  text;
  v_fiche   uuid;
begin
  select c.id, c.salon_id, c.can_book_online, s.booking_config
  into v_client
  from public.clients c
  join public.salons s on s.id = c.salon_id
  where c.id = p_client_id and c.user_id = auth.uid() and c.archived_at is null;

  if not found then
    raise exception 'not_a_client' using errcode = 'P0001';
  end if;
  if not public.salon_takes_bookings(v_client.salon_id) then
    raise exception 'booking_not_enabled' using errcode = 'P0001';
  end if;

  v_config := coalesce(v_client.booking_config, '{}'::jsonb);
  v_buffer := make_interval(mins => coalesce((v_config->>'buffer_between_minutes')::int, 0));

  if coalesce(v_config->>'access_mode', 'public') = 'selected' and not v_client.can_book_online then
    raise exception 'client_not_whitelisted' using errcode = 'P0001';
  end if;

  select sv.id, sv.duration, sv.price, sv.name into v_service
  from public.services sv
  where sv.id = p_service_id and sv.salon_id = v_client.salon_id
    and sv.bookable_online = true and sv.archived_at is null;
  if not found then
    raise exception 'service_not_bookable' using errcode = 'P0001';
  end if;

  if p_start_at <= now() then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  -- The slot must still be one the oracle offers for this operator.
  if not exists (
    select 1 from public.get_available_slots(v_client.salon_id, p_service_id, p_operator_id, (p_start_at at time zone 'Europe/Rome')::date) g
    where g.start_at = p_start_at and g.operator_id = p_operator_id
  ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  v_end_at := p_start_at + make_interval(mins => v_service.duration::int);

  perform pg_advisory_xact_lock(hashtextextended(v_client.salon_id::text || '|' || p_operator_id::text, 0));

  if exists (
    select 1 from public.fiche_services fs
    join public.fiches f on f.id = fs.fiche_id
    where fs.operator_id = p_operator_id
      and coalesce(f.status, '') <> 'cancelled'
      and fs.start_time < v_end_at + v_buffer
      and fs.end_time   > p_start_at - v_buffer
  ) or exists (
    select 1 from public.operator_unavailabilities ou
    where ou.operator_id = p_operator_id
      and ou.start_at < v_end_at + v_buffer
      and ou.end_at   > p_start_at - v_buffer
  ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  v_status := case when coalesce((v_config->>'require_approval')::boolean, false)
                   then 'pending_approval' else 'created' end;

  insert into public.fiches (salon_id, client_id, datetime, status, note, booking_source)
  values (v_client.salon_id, p_client_id, p_start_at, v_status, nullif(left(p_note, 500), ''), 'online')
  returning id into v_fiche;

  insert into public.fiche_services (
    fiche_id, salon_id, operator_id, service_id, name,
    start_time, end_time, duration, list_price, final_price
  ) values (
    v_fiche, v_client.salon_id, p_operator_id, p_service_id, v_service.name,
    p_start_at, v_end_at, v_service.duration::int,
    coalesce(v_service.price, 0), coalesce(v_service.price, 0)
  );

  fiche_id := v_fiche; status := v_status; salon_id := v_client.salon_id; service_name := v_service.name;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.client_app_catalog(p_salon_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_open boolean := public.salon_takes_bookings(p_salon_id);
begin
  if not exists (
    select 1 from public.clients c
    where c.user_id = auth.uid() and c.salon_id = p_salon_id and c.archived_at is null
  ) then
    raise exception 'not_a_client' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sv.id,
        'name', sv.name,
        'description', sv.description,
        'duration', sv.duration,
        'price', sv.price,
        'image_url', sv."imageUrl",
        'category', sc.name,
        'bookable', sv.bookable_online and v_open
      ) order by sc.name nulls last, sv.name)
      from public.services sv
      left join public.service_categories sc on sc.id = sv.category_id
      where sv.salon_id = p_salon_id and sv.archived_at is null and sv.name is not null
    ), '[]'::jsonb),
    'operators', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'first_name', o."firstName",
        'avatar_url', o.avatar_url
      ) order by o."firstName")
      from public.operators o
      where o.salon_id = p_salon_id and o.archived_at is null
    ), '[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'description', p.description,
        'price', p.sell_price,
        'image_url', p."imageUrl",
        'size_ml', p.quantity_ml,
        'category', pc.name,
        'brand', m.name,
        'available', coalesce(s.track_inventory, false) = false or coalesce(p.stock_quantity, 0) > 0
      ) order by pc.name nulls last, p.name)
      from public.products p
      join public.salons s on s.id = p.salon_id
      left join public.product_categories pc on pc.id = p.product_category_id
      left join public.manufacturers m on m.id = p.manufacturer_id
      where p.salon_id = p_salon_id and p.archived_at is null
        and p.is_for_retail is true and p.name is not null
    ), '[]'::jsonb)
  );
end;
$function$;

-- New column, so the function has to be dropped first.
drop function if exists public.client_app_profiles();
CREATE OR REPLACE FUNCTION public.client_app_profiles()
 RETURNS TABLE(client_id uuid, first_name text, last_name text, phone_prefix text, phone_number text, birth_date text, salon_id uuid, salon_name text, salon_slug text, salon_logo_url text, salon_cover_url text, salon_brand_color text, salon_address text, salon_city text, salon_phone text, operating_hours jsonb, booking_enabled boolean, can_book boolean, allow_operator_choice boolean, cancel_window_hours integer, public_message text, max_lead_days integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    c.id, c."firstName", c."lastName", c."phonePrefix", c."phoneNumber", c."birthDate"::text,
    s.id, s.name, s.slug, s.logo_url, s.cover_url, s.brand_color, s.address, s.city, s.phone,
    s.operating_hours::jsonb,
    o.takes_bookings,
    o.takes_bookings and (
      coalesce(s.booking_config->>'access_mode', 'public') <> 'selected' or c.can_book_online
    ),
    coalesce((s.booking_config->>'allow_operator_choice')::boolean, false),
    coalesce((s.booking_config->>'cancel_window_hours')::int, 24),
    nullif(s.booking_config->>'public_message', ''),
    coalesce((s.booking_config->>'max_lead_days')::int, 60)
  from public.clients c
  join public.salons s on s.id = c.salon_id
  cross join lateral (select public.salon_takes_bookings(s.id) as takes_bookings) o
  where c.user_id = auth.uid()
    and c.archived_at is null
  order by s.name;
$function$;
revoke execute on function public.client_app_profiles() from public, anon;
grant execute on function public.client_app_profiles() to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.client_app_appointments()
 RETURNS TABLE(fiche_id uuid, client_id uuid, salon_id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, status text, total numeric, can_cancel boolean, services jsonb, products jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with mine as (
    select c.id from public.clients c where c.user_id = auth.uid()
  )
  select
    f.id,
    f.client_id,
    f.salon_id,
    coalesce(min(fs.start_time), f.datetime),
    max(fs.end_time),
    f.status,
    -- What the client pays: a manual total is the price before coupons.
    greatest(0, coalesce(
      f.total_override,
      coalesce((select sum(x.final_price) from public.fiche_services x where x.fiche_id = f.id), 0)
      -- fiche_products.final_price is the whole line: never multiply by quantity.
      + coalesce((select sum(p.final_price) from public.fiche_products p where p.fiche_id = f.id), 0)
    ) - coalesce((select sum(r.amount_applied) from public.coupon_redemptions r where r.fiche_id = f.id), 0)),
    f.status in ('created', 'pending_approval')
      and coalesce(min(fs.start_time), f.datetime)
          - make_interval(hours => coalesce((s.booking_config->>'cancel_window_hours')::int, 24)) > now(),
    coalesce(
      (select jsonb_agg(jsonb_build_object(
          'name', x.name,
          'starts_at', x.start_time,
          'duration', x.duration,
          'price', x.final_price,
          'operator', o."firstName",
          'operator_avatar', o.avatar_url,
          'image_url', sv."imageUrl"
        ) order by x.start_time)
       from public.fiche_services x
       left join public.operators o on o.id = x.operator_id
       left join public.services sv on sv.id = x.service_id
       where x.fiche_id = f.id),
      '[]'::jsonb),
    coalesce(
      (select jsonb_agg(jsonb_build_object(
          'name', coalesce(pr.name, p.name),
          'quantity', p.quantity,
          'image_url', pr."imageUrl",
          'price', p.final_price
        ))
       from public.fiche_products p
       left join public.products pr on pr.id = p.product_id
       where p.fiche_id = f.id),
      '[]'::jsonb)
  from public.fiches f
  join mine on mine.id = f.client_id
  join public.salons s on s.id = f.salon_id
  left join public.fiche_services fs on fs.fiche_id = f.id
  group by f.id, s.booking_config
  order by 4 desc;
$function$;

-- ── Rate limits ─────────────────────────────────────────────────────────────
-- Fixed windows, written only by the server. Keys never hold a raw address:
-- the caller hashes IPs, emails and phones first.
create table if not exists public.rate_limits (
  key          text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 1,
  primary key (key, window_start)
);
create index if not exists rate_limits_window_idx on public.rate_limits (window_start);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- Counts one hit and answers whether it is within the limit.
create or replace function public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits   integer;
begin
  insert into public.rate_limits as r (key, window_start) values (p_key, v_window)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;

  -- The first hit of a window sweeps what is long past.
  if v_hits = 1 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;
  return v_hits <= p_max;
end;
$$;
revoke execute on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;
