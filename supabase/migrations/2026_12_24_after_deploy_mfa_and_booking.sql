-- APPLY ONLY AFTER THE DEPLOY that ships the code step on the login page and
-- the booking route that calls create_online_booking from the server.
-- Applied earlier, it locks out accounts with two-factor on and stops web
-- bookings made through the old route.

-- ── Web bookings go through /api/public/bookings, where the rate limits are ─
revoke execute on function public.create_online_booking(uuid, uuid, uuid, timestamptz, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke execute on function public.is_client_allowed_to_book(uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_online_booking(uuid, uuid, uuid, timestamptz, text, text, text, text, text, text) to service_role;
grant execute on function public.is_client_allowed_to_book(uuid, text, text) to service_role;

-- ── A session that skipped the second factor sees no salon data ─────────────
create or replace function public.session_needs_mfa()
returns boolean
language sql
stable security definer
set search_path to 'public', 'auth', 'pg_temp'
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;

create or replace function public.get_user_salon_id()
returns uuid
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select case when public.session_needs_mfa() then null else coalesce(
    (select i.salon_id from public.super_admin_impersonation i
       join public.profiles p on p.id = i.user_id and p.is_platform_admin
      where i.user_id = auth.uid()),
    (select a.salon_id from public.user_active_salon a
       join public.user_salon_memberships m on m.user_id = a.user_id and m.salon_id = a.salon_id
      where a.user_id = auth.uid()),
    (select m.salon_id from public.user_salon_memberships m
      where m.user_id = auth.uid()
      order by m.is_primary desc, m.joined_at asc
      limit 1)
  ) end;
$$;

create or replace function public.get_user_role()
returns text
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select case when public.session_needs_mfa() then null else coalesce(
    (select 'admin' from public.profiles p where p.id = auth.uid() and (p.is_platform_admin or p.role = 'admin')),
    (select m.role from public.user_salon_memberships m
      where m.user_id = auth.uid() and m.salon_id = public.get_user_salon_id())
  ) end;
$$;

-- ── Evaluate the salon once per query ───────────────────────────────────────
-- These tables have a second read policy, which stops Postgres from using the
-- salon_id index and calls the function on every row. The subselect runs once.
alter policy fiches_select on public.fiches using (salon_id = (select public.get_user_salon_id()));
alter policy coupons_select on public.coupons using (salon_id = (select public.get_user_salon_id()));
alter policy user_salon_memberships_staff_select on public.user_salon_memberships
  using (salon_id = (select public.get_user_salon_id()));

-- ── Client photos are private ───────────────────────────────────────────────
-- Anyone with the address could open a client's photo. The app now asks for a
-- link that lasts one hour (useClientPhoto), which needs a read policy.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-photos', 'client-photos', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists client_photos_select on storage.objects;
create policy client_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'client-photos' and (storage.foldername(name))[1] = (select public.get_user_salon_id())::text);
