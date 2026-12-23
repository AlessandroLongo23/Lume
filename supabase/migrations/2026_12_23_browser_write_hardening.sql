-- Closes writes and calls that the browser never needs. Every statement here
-- is safe with the code already in production: the app writes these through
-- the service role.

-- 1. salons: billing, trial, credits and is_test were writable by the owner
--    with the public key. Only server routes write this table.
drop policy if exists salons_update_owner on public.salons;
revoke insert, update, delete on public.salons from anon, authenticated;

-- 2. profiles: the live database already limits these columns, but no
--    migration said so. A database built from the repo let users set their own
--    role and is_platform_admin.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (first_name, last_name) on public.profiles to authenticated;

-- 3. reviews show on the public home page: only salon staff may write one.
drop policy if exists "users insert own review" on public.reviews;
create policy "users insert own review" on public.reviews
  for insert to authenticated
  with check (author_id = (select auth.uid()) and (select public.get_user_role()) in ('owner', 'operator'));

drop policy if exists "users update own review" on public.reviews;
create policy "users update own review" on public.reviews
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and (select public.get_user_role()) in ('owner', 'operator'));

-- 4. Functions the server calls with the service role, open to anyone until now.
revoke execute on function public.adjust_product_stock(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.adjust_product_stock(uuid, uuid, integer) to service_role;

do $$
declare f regprocedure;
begin
  select p.oid::regprocedure into f
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'platform_salon_stats';
  if f is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end if;
end $$;
