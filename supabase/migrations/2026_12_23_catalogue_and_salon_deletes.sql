-- Deletions as single transactions. The API routes used to send thousands of
-- ids in the URL, which fails above about 200 rows, and removed whole fiches
-- to delete one service.
--
-- Deleting a service, a product or an operator never touches past fiches: the
-- lines keep their name and price and only lose the link. Money already taken
-- stays in the reports.
--
-- Service role only. Every function filters by salon.

create or replace function public.delete_services(p_salon_id uuid, p_ids uuid[])
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $$
declare
  v_ids   uuid[];
  v_count integer;
begin
  select array_agg(id) into v_ids from public.services where salon_id = p_salon_id and id = any (p_ids);
  if v_ids is null then return 0; end if;

  update public.fiche_services set service_id = null where service_id = any (v_ids);
  delete from public.service_products where service_id = any (v_ids);
  delete from public.services where id = any (v_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.delete_service_category(p_salon_id uuid, p_id uuid)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $$
declare v_count integer;
begin
  perform public.delete_services(
    p_salon_id,
    array(select id from public.services where salon_id = p_salon_id and category_id = p_id)
  );
  delete from public.service_categories where id = p_id and salon_id = p_salon_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.delete_products(p_salon_id uuid, p_ids uuid[])
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $$
declare
  v_ids   uuid[];
  v_count integer;
begin
  select array_agg(id) into v_ids from public.products where salon_id = p_salon_id and id = any (p_ids);
  if v_ids is null then return 0; end if;

  update public.fiche_products set product_id = null where product_id = any (v_ids);
  delete from public.order_products where product_id = any (v_ids);
  delete from public.service_products where product_id = any (v_ids);
  delete from public.products where id = any (v_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.delete_product_category(p_salon_id uuid, p_id uuid)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $$
declare v_count integer;
begin
  perform public.delete_products(
    p_salon_id,
    array(select id from public.products where salon_id = p_salon_id and product_category_id = p_id)
  );
  delete from public.product_categories where id = p_id and salon_id = p_salon_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Takes people off a salon's team. The owner is never touched, and a profile
-- stays: the person may join another salon with the same login.
create or replace function public.remove_staff_access(p_salon_id uuid, p_user_ids uuid[])
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare v_users uuid[];
begin
  select array_agg(u) into v_users
    from unnest(p_user_ids) u
   where u is not null
     and not exists (select 1 from public.salons s where s.id = p_salon_id and s.owner_id = u);
  if v_users is null then return; end if;

  delete from public.user_salon_memberships where salon_id = p_salon_id and user_id = any (v_users);
  delete from public.user_active_salon      where salon_id = p_salon_id and user_id = any (v_users);
  update public.profiles set salon_id = null where salon_id = p_salon_id and id = any (v_users);
end;
$$;

-- Which of these logins nothing in the app uses any more, so that they can be
-- deleted. Every reference counts: deleting an owner's login deletes the salon.
create or replace function public.unused_logins(p_ids uuid[])
returns uuid[]
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(array_agg(distinct u), '{}')
    from unnest(p_ids) u
   where u is not null
     and not exists (select 1 from public.salons s where s.owner_id = u)
     and not exists (select 1 from public.operators o where o.user_id = u)
     and not exists (select 1 from public.clients c where c.user_id = u)
     and not exists (select 1 from public.user_salon_memberships m where m.user_id = u)
     and not exists (select 1 from public.profiles p where p.id = u);
$$;

-- An appointment without an operator is not drawn on the calendar, so cards
-- with open appointments ahead cannot go. The owner's card never goes. The
-- people behind the cards lose their access to the salon.
create or replace function public.delete_operators(p_salon_id uuid, p_ids uuid[])
returns table (operator_id uuid, user_id uuid)
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $$
#variable_conflict use_column
declare
  v_ids    uuid[];
  v_users  uuid[];
  v_future integer;
begin
  select array_agg(o.id), array_agg(o.user_id) filter (where o.user_id is not null)
    into v_ids, v_users
    from public.operators o
    join public.salons s on s.id = o.salon_id
   where o.salon_id = p_salon_id
     and o.id = any (p_ids)
     and o.user_id is distinct from s.owner_id;
  if v_ids is null then return; end if;

  select count(distinct fs.fiche_id) into v_future
    from public.fiche_services fs
    join public.fiches f on f.id = fs.fiche_id
   where fs.operator_id = any (v_ids)
     and fs.start_time >= now()
     and f.status is distinct from 'completed'
     and f.status is distinct from 'cancelled';
  if v_future > 0 then
    raise exception 'operator_has_appointments' using errcode = 'P0001', detail = v_future::text;
  end if;

  update public.fiche_services set operator_id = null where operator_id = any (v_ids);
  return query
    delete from public.operators o where o.id = any (v_ids) returning o.id, o.user_id;

  perform public.remove_staff_access(p_salon_id, v_users);
  -- A staff profile with no salon, no card and no admin rights left goes too.
  delete from public.profiles p
   where p.id = any (v_users)
     and not p.is_platform_admin and p.role is distinct from 'admin'
     and not exists (select 1 from public.user_salon_memberships m where m.user_id = p.id)
     and not exists (select 1 from public.operators o where o.user_id = p.id)
     and not exists (select 1 from public.salons s where s.owner_id = p.id);
end;
$$;

-- Returns the logins that were attached, so the caller can clean up the ones
-- nothing else uses.
create or replace function public.delete_clients(p_salon_id uuid, p_ids uuid[])
returns table (client_id uuid, user_id uuid)
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $$
#variable_conflict use_column
declare v_ids uuid[];
begin
  select array_agg(id) into v_ids from public.clients where salon_id = p_salon_id and id = any (p_ids);
  if v_ids is null then return; end if;

  delete from public.fiches where client_id = any (v_ids);
  return query
    delete from public.clients c where c.id = any (v_ids) returning c.id, c.user_id;
end;
$$;

-- "Elimina tutti" from a list page.
create or replace function public.delete_all_rows(p_salon_id uuid, p_entity text)
returns uuid[]
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '120s'
as $$
declare v_users uuid[] := '{}';
begin
  if p_salon_id is null then
    raise exception 'salon_required';
  end if;

  case p_entity
    when 'clients' then
      delete from public.fiches where salon_id = p_salon_id;
      with gone as (delete from public.clients where salon_id = p_salon_id returning user_id)
      select coalesce(array_agg(distinct user_id) filter (where user_id is not null), '{}') into v_users from gone;
    when 'operators' then
      select coalesce(array_agg(distinct d.user_id) filter (where d.user_id is not null), '{}') into v_users
        from public.delete_operators(p_salon_id, array(select id from public.operators where salon_id = p_salon_id)) d;
    when 'services' then
      perform public.delete_services(p_salon_id, array(select id from public.services where salon_id = p_salon_id));
    when 'products' then
      perform public.delete_products(p_salon_id, array(select id from public.products where salon_id = p_salon_id));
    when 'orders' then
      delete from public.order_products where order_id in (select id from public.orders where salon_id = p_salon_id);
      delete from public.orders where salon_id = p_salon_id;
    when 'fiches' then
      delete from public.fiches where salon_id = p_salon_id;
    when 'coupons' then
      delete from public.coupons where salon_id = p_salon_id;
    when 'abbonamenti' then
      delete from public.abbonamenti where salon_id = p_salon_id;
    else
      raise exception 'unknown_entity';
  end case;
  return v_users;
end;
$$;

-- A whole salon. Tables that reference salons with ON DELETE CASCADE go with
-- the last statement; the ones cleared here are referenced without a cascade.
-- People who also work in, or own, another salon keep their profile.
create or replace function public.delete_salon(p_salon_id uuid)
returns uuid[]
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '120s'
as $$
declare v_users uuid[];
begin
  select coalesce(array_agg(distinct u), '{}') into v_users
    from (
      select user_id as u from public.operators where salon_id = p_salon_id
      union select user_id from public.clients where salon_id = p_salon_id
      union select user_id from public.user_salon_memberships where salon_id = p_salon_id
    ) x
   where u is not null;

  delete from public.fiches           where salon_id = p_salon_id;
  delete from public.fiche_products   where salon_id = p_salon_id;
  delete from public.fiche_payments   where salon_id = p_salon_id;
  delete from public.order_products   where salon_id = p_salon_id;
  delete from public.orders           where salon_id = p_salon_id;
  delete from public.service_products where salon_id = p_salon_id;
  delete from public.coupons          where salon_id = p_salon_id;
  delete from public.abbonamenti      where salon_id = p_salon_id;
  delete from public.products         where salon_id = p_salon_id;
  delete from public.services         where salon_id = p_salon_id;
  delete from public.operators        where salon_id = p_salon_id;
  delete from public.clients          where salon_id = p_salon_id;
  delete from public.user_salon_memberships where salon_id = p_salon_id;
  delete from public.user_active_salon      where salon_id = p_salon_id;

  update public.profiles p set salon_id = null
   where p.salon_id = p_salon_id
     and (
       p.is_platform_admin or p.role = 'admin'
       or exists (select 1 from public.user_salon_memberships m where m.user_id = p.id)
       or exists (select 1 from public.salons s where s.owner_id = p.id and s.id <> p_salon_id)
     );
  delete from public.profiles where salon_id = p_salon_id;

  delete from public.salons where id = p_salon_id;
  return v_users;
end;
$$;

do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('delete_services', 'delete_service_category', 'delete_products', 'delete_product_category',
                         'remove_staff_access', 'unused_logins', 'delete_operators', 'delete_clients', 'delete_all_rows', 'delete_salon')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Orders pointed their supplier at the operators table, so none could be saved.
alter table public.orders drop constraint if exists orders_operator_id_fkey;
alter table public.orders drop constraint if exists orders_supplier_id_fkey;
alter table public.orders
  add constraint orders_supplier_id_fkey foreign key (supplier_id) references public.suppliers(id);
