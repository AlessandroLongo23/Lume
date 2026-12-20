-- Client mobile app (Lume app for the salon's own clients).
--
-- Access without email: staff open "App Lume" on a client's page and show a
-- QR code (or send the same link on WhatsApp from the salon phone). The app
-- posts the token to /api/app/claim, which creates (or reuses) a phone-based
-- auth user, links clients.user_id and returns a one-time sign-in hash.
-- Later logins on a new phone use a WhatsApp/SMS code to the same number
-- (signInWithOtp, shouldCreateUser: false), so only invited clients get in.
--
-- The app reads through the SECURITY DEFINER functions below. Each one gates
-- on clients.user_id = auth.uid(), so no tenant table needs a new RLS policy
-- for the client role, and staff-only columns (cost prices, stock counts,
-- internal notes, technical formulas) never leave the database.

-- ─── Salon cover photo ─────────────────────────────────────────────────────
-- The wide photo at the top of the app's home screen. Optional: the app
-- falls back to a plain header when a salon has not uploaded one.
alter table public.salons add column if not exists cover_url text;

comment on column public.salons.cover_url is 'Wide photo shown at the top of the client app home. Optional.';


-- ─── Invites ────────────────────────────────────────────────────────────────
create table public.client_app_invites (
  id          uuid primary key default gen_random_uuid(),
  salon_id    uuid not null references public.salons(id) on delete cascade,
  client_id   uuid not null references public.clients(id) on delete cascade,
  -- sha256 hex of the token; the token itself only lives in the QR / link.
  token_hash  text not null unique,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '7 days'),
  claimed_at  timestamptz,
  claimed_by  uuid references auth.users(id) on delete set null
);

create index client_app_invites_client_idx on public.client_app_invites (client_id);

alter table public.client_app_invites enable row level security;

create policy "client_app_invites_select" on public.client_app_invites
  for select to authenticated using (salon_id = public.get_user_salon_id());
create policy "client_app_invites_insert" on public.client_app_invites
  for insert to authenticated with check (salon_id = public.get_user_salon_id());
create policy "client_app_invites_update" on public.client_app_invites
  for update to authenticated using (salon_id = public.get_user_salon_id())
  with check (salon_id = public.get_user_salon_id());
create policy "client_app_invites_delete" on public.client_app_invites
  for delete to authenticated using (salon_id = public.get_user_salon_id());

comment on table public.client_app_invites is
  'Single-use QR/WhatsApp invites that link a clients row to a phone-based auth user for the client app.';


-- ─── Service-role helper: auth user by phone ───────────────────────────────
-- auth.users.phone is stored as digits without the leading "+".
create or replace function public.app_find_auth_user_by_phone(p_phone text)
returns uuid
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select id from auth.users where phone = regexp_replace(p_phone, '[^0-9]', '', 'g') limit 1;
$$;

revoke execute on function public.app_find_auth_user_by_phone(text) from public, anon, authenticated;
grant  execute on function public.app_find_auth_user_by_phone(text) to service_role;


-- ─── client_app_profiles: who am I, at which salons ────────────────────────
create or replace function public.client_app_profiles()
returns table (
  client_id             uuid,
  first_name            text,
  last_name             text,
  phone_prefix          text,
  phone_number          text,
  birth_date            text,
  salon_id              uuid,
  salon_name            text,
  salon_slug            text,
  salon_logo_url        text,
  salon_cover_url       text,
  salon_brand_color     text,
  salon_address         text,
  salon_city            text,
  salon_phone           text,
  operating_hours       jsonb,
  booking_enabled       boolean,
  can_book              boolean,
  allow_operator_choice boolean,
  cancel_window_hours   int,
  public_message        text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    c.id, c."firstName", c."lastName", c."phonePrefix", c."phoneNumber", c."birthDate"::text,
    s.id, s.name, s.slug, s.logo_url, s.cover_url, s.brand_color, s.address, s.city, s.phone,
    s.operating_hours::jsonb,
    s.booking_enabled,
    s.booking_enabled and (
      coalesce(s.booking_config->>'access_mode', 'public') <> 'selected' or c.can_book_online
    ),
    coalesce((s.booking_config->>'allow_operator_choice')::boolean, false),
    coalesce((s.booking_config->>'cancel_window_hours')::int, 24),
    nullif(s.booking_config->>'public_message', '')
  from public.clients c
  join public.salons s on s.id = c.salon_id
  where c.user_id = auth.uid()
    and c.archived_at is null
  order by s.name;
$$;


-- ─── client_app_appointments: past and future, with lines ──────────────────
create or replace function public.client_app_appointments()
returns table (
  fiche_id     uuid,
  client_id    uuid,
  salon_id     uuid,
  starts_at    timestamptz,
  ends_at      timestamptz,
  status       text,
  total        numeric,
  can_cancel   boolean,
  services     jsonb,
  products     jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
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
    coalesce(
      f.total_override,
      coalesce((select sum(x.final_price) from public.fiche_services x where x.fiche_id = f.id), 0)
      -- fiche_products.final_price is the whole line: never multiply by quantity.
      + coalesce((select sum(p.final_price) from public.fiche_products p where p.fiche_id = f.id), 0)
    ),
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
          'name', pr.name,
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
$$;


-- ─── client_app_catalog: what the salon offers ─────────────────────────────
-- Shows every active service (bookable_online marks which ones the app can
-- book) and retail products only. No cost prices, no stock counts.
create or replace function public.client_app_catalog(p_salon_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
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
        'bookable', sv.bookable_online and s.booking_enabled
      ) order by sc.name nulls last, sv.name)
      from public.services sv
      join public.salons s on s.id = sv.salon_id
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
$$;


-- ─── client_app_book: book as the signed-in client ─────────────────────────
-- Same rules as create_online_booking (booking toggle, bookable service,
-- whitelist in `selected` mode, per-operator lock, slot re-check, approval
-- flag), but the client is the caller's own row: no find-or-create by phone,
-- which could pick a relative who shares the number.
create or replace function public.client_app_book(
  p_client_id   uuid,
  p_service_id  uuid,
  p_operator_id uuid,
  p_start_at    timestamptz,
  p_note        text
)
returns table (fiche_id uuid, status text, salon_id uuid, service_name text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client  record;
  v_service record;
  v_config  jsonb;
  v_buffer  interval;
  v_end_at  timestamptz;
  v_status  text;
  v_fiche   uuid;
begin
  select c.id, c.salon_id, c.can_book_online, s.booking_enabled, s.booking_config
  into v_client
  from public.clients c
  join public.salons s on s.id = c.salon_id
  where c.id = p_client_id and c.user_id = auth.uid() and c.archived_at is null;

  if not found then
    raise exception 'not_a_client' using errcode = 'P0001';
  end if;
  if v_client.booking_enabled is not true then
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
$$;


-- ─── client_app_cancel: cancel one of my own appointments ──────────────────
create or replace function public.client_app_cancel(p_fiche_id uuid)
returns table (fiche_id uuid, salon_id uuid, operator_id uuid, service_name text, start_at timestamptz, client_first text, client_last text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v record;
begin
  select f.id, f.salon_id, f.status, fs.start_time, fs.operator_id, fs.name,
         c."firstName" as cfirst, c."lastName" as clast,
         coalesce((s.booking_config->>'cancel_window_hours')::int, 24) as window_hrs
  into v
  from public.fiches f
  join public.clients c on c.id = f.client_id
  join public.salons s on s.id = f.salon_id
  left join public.fiche_services fs on fs.fiche_id = f.id
  where f.id = p_fiche_id and c.user_id = auth.uid()
  order by fs.start_time asc
  limit 1
  for update of f;

  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;
  if v.status = 'cancelled' then
    raise exception 'already_cancelled' using errcode = 'P0001';
  end if;
  if v.status not in ('created', 'pending_approval') then
    raise exception 'not_cancellable' using errcode = 'P0001';
  end if;
  if v.start_time - make_interval(hours => v.window_hrs) <= now() then
    raise exception 'cancel_window_passed' using errcode = 'P0001';
  end if;

  update public.fiches set status = 'cancelled' where id = v.id;

  insert into public.fiche_edits (salon_id, fiche_id, edited_by, changes, reason)
  values (v.salon_id, v.id, null,
          jsonb_build_object('status', jsonb_build_object('old', v.status, 'new', 'cancelled')),
          'client_cancel_app');

  fiche_id := v.id; salon_id := v.salon_id; operator_id := v.operator_id; service_name := v.name;
  start_at := v.start_time; client_first := v.cfirst; client_last := v.clast;
  return next;
end;
$$;


-- ─── Grants: signed-in clients only ────────────────────────────────────────
revoke execute on function public.client_app_profiles()                                     from public, anon;
revoke execute on function public.client_app_appointments()                                 from public, anon;
revoke execute on function public.client_app_catalog(uuid)                                  from public, anon;
revoke execute on function public.client_app_book(uuid, uuid, uuid, timestamptz, text)      from public, anon;
revoke execute on function public.client_app_cancel(uuid)                                   from public, anon;
grant  execute on function public.client_app_profiles()                                     to authenticated;
grant  execute on function public.client_app_appointments()                                 to authenticated;
grant  execute on function public.client_app_catalog(uuid)                                  to authenticated;
grant  execute on function public.client_app_book(uuid, uuid, uuid, timestamptz, text)      to authenticated;
grant  execute on function public.client_app_cancel(uuid)                                   to authenticated;


-- ─── Activity log: name app clients as actors ──────────────────────────────
-- Bookings and cancellations from the app run with the client's JWT, so the
-- log_activity() trigger records them; without this fallback the actor shows
-- blank on the Attività page. Staff names still win.
create or replace function public.actor_display_name(p_uid uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(
    (select nullif(btrim(coalesce(o."firstName",'') || ' ' || coalesce(o."lastName",'')), '')
       from public.operators o where o.user_id = p_uid limit 1),
    (select nullif(btrim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), '')
       from public.profiles p where p.id = p_uid limit 1),
    (select p.email from public.profiles p where p.id = p_uid limit 1),
    (select nullif(btrim(coalesce(c."firstName",'') || ' ' || coalesce(c."lastName",'')), '') || ' (app)'
       from public.clients c where c.user_id = p_uid order by c.created_at limit 1)
  );
$function$;
