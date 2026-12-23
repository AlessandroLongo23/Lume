-- Who can reach a salon, and as what, comes from one place: the membership.
-- Checked on production on 2026-12-23: every profile with a salon has the
-- matching membership and role, so nobody loses access.

-- 1. The active salon counts only while the person is a member of it. Before,
--    user_active_salon and profiles.salon_id were trusted on their own, so
--    people kept their access after leaving, and a salon where someone is only
--    a client could be made "active".
create or replace function public.get_user_salon_id()
returns uuid
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(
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
  );
$$;

-- 2. The role belongs to the salon being used. profiles.role holds one value
--    per person, wrong for whoever owns a salon and works in another.
create or replace function public.get_user_role()
returns text
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(
    (select 'admin' from public.profiles p where p.id = auth.uid() and (p.is_platform_admin or p.role = 'admin')),
    (select m.role from public.user_salon_memberships m
      where m.user_id = auth.uid() and m.salon_id = public.get_user_salon_id())
  );
$$;

-- 3. One person can be an operator in several salons, with one card in each.
alter table public.operators drop constraint if exists operators_user_id_key;
create unique index if not exists operators_salon_user_key
  on public.operators (salon_id, user_id) where user_id is not null;

-- 4. Looks a login up by the address Supabase signs in with. The app used
--    profiles.email and clients.email, which can be out of date or typed wrong.
create or replace function public.find_auth_user_by_email(p_email text)
returns uuid
language sql
stable security definer
set search_path to 'public', 'auth', 'pg_temp'
as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
$$;
revoke execute on function public.find_auth_user_by_email(text) from public, anon, authenticated;
grant execute on function public.find_auth_user_by_email(text) to service_role;

-- 5. Accepting a team invite also links the operator card the owner prepared,
--    or makes one, so the person shows on the calendar.
create or replace function public.claim_membership_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_invite  public.pending_membership_invites%rowtype;
  v_user_id uuid := auth.uid();
  v_email   text;
  v_card    public.operators%rowtype;
begin
  if v_user_id is null then
    return jsonb_build_object('error', 'invite_wrong_user');
  end if;

  select email into v_email from auth.users where id = v_user_id;

  select * into v_invite
    from public.pending_membership_invites
   where token = p_token and lower(email) = lower(v_email)
     for update;
  -- Same answer for a wrong token and a wrong address, so tokens cannot be probed.
  if not found then
    return jsonb_build_object('error', 'invite_not_found');
  end if;
  if v_invite.claimed_at is not null then
    return jsonb_build_object('error', 'invite_already_claimed');
  end if;
  if v_invite.declined_at is not null then
    return jsonb_build_object('error', 'invite_declined');
  end if;
  if v_invite.expires_at < now() then
    return jsonb_build_object('error', 'invite_expired');
  end if;

  select * into v_card
    from public.operators
   where salon_id = v_invite.salon_id and user_id = v_user_id
   limit 1;
  if not found then
    select * into v_card
      from public.operators
     where salon_id = v_invite.salon_id and user_id is null and archived_at is null
       and lower(email) = lower(v_email)
     order by created_at
     limit 1
       for update;
    if found then
      update public.operators set user_id = v_user_id, must_change_password = false where id = v_card.id;
    else
      insert into public.operators (salon_id, user_id, "firstName", "lastName", email)
      select v_invite.salon_id, v_user_id,
             coalesce(nullif(p.first_name, ''), split_part(v_email, '@', 1)), coalesce(p.last_name, ''), v_email
        from (select 1) one left join public.profiles p on p.id = v_user_id
      returning * into v_card;
    end if;
  end if;

  -- Someone who was only a client so far has no staff profile yet.
  insert into public.profiles (id, salon_id, first_name, last_name, email, role)
  values (v_user_id, v_invite.salon_id, v_card."firstName", v_card."lastName", v_email, v_invite.target_role)
  on conflict (id) do nothing;

  insert into public.user_salon_memberships (user_id, salon_id, role, is_primary)
  values (v_user_id, v_invite.salon_id, v_invite.target_role, false)
  on conflict (user_id, salon_id) do nothing;

  insert into public.user_active_salon (user_id, salon_id, updated_at)
  values (v_user_id, v_invite.salon_id, now())
  on conflict (user_id) do update set salon_id = excluded.salon_id, updated_at = excluded.updated_at;

  update public.pending_membership_invites set claimed_at = now() where id = v_invite.id;

  return jsonb_build_object('success', true, 'salon_id', v_invite.salon_id);
end;
$$;
revoke execute on function public.claim_membership_invite(text) from public, anon;
grant execute on function public.claim_membership_invite(text) to authenticated;

-- 6. Deleting a whole fiche works for a platform admin inside a salon too.
drop policy if exists fiches_delete on public.fiches;
create policy fiches_delete on public.fiches
  for delete using (salon_id = public.get_user_salon_id() and public.get_user_role() in ('owner', 'admin'));
