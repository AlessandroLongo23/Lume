-- Saving and closing a fiche become one transaction each, gift cards get their
-- money back when a fiche goes, and lines survive their catalogue entry.
-- Additive: the code already in production keeps working with all of it.

-- 1. Product lines keep the product's name, like service lines already do, so a
--    deleted product no longer has to take past lines and revenue with it.
alter table public.fiche_products add column if not exists name text;

update public.fiche_products fp
   set name = p.name
  from public.products p
 where p.id = fp.product_id and fp.name is null;

alter table public.fiche_products alter column product_id drop not null;

create or replace function public.fn_fiche_product_name()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if new.name is null and new.product_id is not null then
    select p.name into new.name from public.products p where p.id = new.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_fiche_products_name on public.fiche_products;
create trigger trg_fiche_products_name
  before insert on public.fiche_products
  for each row execute function public.fn_fiche_product_name();

-- 2. Service lines go with their fiche. Two foreign keys cover the same column;
--    PostgREST embeds name the first one, so both stay.
alter table public.fiche_services drop constraint if exists fiche_services_fiche_id_fkey;
alter table public.fiche_services
  add constraint fiche_services_fiche_id_fkey foreign key (fiche_id) references public.fiches(id) on delete cascade;
alter table public.fiche_services drop constraint if exists fish_services_fish_id_fkey;
alter table public.fiche_services
  add constraint fish_services_fish_id_fkey foreign key (fiche_id) references public.fiches(id) on delete cascade;

-- 3. Foreign keys without an index: every delete scanned the whole child table.
create index if not exists idx_fiches_client_id             on public.fiches (client_id);
create index if not exists idx_fiche_services_service_id    on public.fiche_services (service_id);
create index if not exists idx_fiche_services_operator_id   on public.fiche_services (operator_id);
create index if not exists idx_fiche_products_product_id    on public.fiche_products (product_id);
create index if not exists idx_fiche_products_salon_id      on public.fiche_products (salon_id);
create index if not exists idx_fiche_payments_salon_id      on public.fiche_payments (salon_id);
create index if not exists idx_order_products_order_id      on public.order_products (order_id);
create index if not exists idx_order_products_product_id    on public.order_products (product_id);
create index if not exists idx_service_products_service_id  on public.service_products (service_id);
create index if not exists idx_service_products_product_id  on public.service_products (product_id);
create index if not exists idx_fiche_edits_fiche_id         on public.fiche_edits (fiche_id);
create index if not exists idx_whatsapp_tx_fiche_id         on public.whatsapp_credit_transactions (fiche_id);

-- 4. Stock moves whoever sells the product. The triggers ran with the caller's
--    permissions, and only owners may update products, so an operator's sale
--    left the stock untouched.
alter function public.fn_sync_stock_from_fiche_products() security definer set search_path to 'public', 'pg_temp';
alter function public.fn_sync_stock_from_order_products() security definer set search_path to 'public', 'pg_temp';

-- 5. Staff may take a line off a fiche that is still open. Closed fiches, and
--    deleting a whole fiche, stay with the owner.
drop policy if exists fiche_services_delete on public.fiche_services;
create policy fiche_services_delete on public.fiche_services
  for delete using (
    salon_id = public.get_user_salon_id()
    and (
      public.get_user_role() in ('owner', 'admin')
      or exists (select 1 from public.fiches f where f.id = fiche_id and f.status is distinct from 'completed')
    )
  );

drop policy if exists fiche_products_delete on public.fiche_products;
create policy fiche_products_delete on public.fiche_products
  for delete using (
    salon_id = public.get_user_salon_id()
    and (
      public.get_user_role() in ('owner', 'admin')
      or exists (select 1 from public.fiches f where f.id = fiche_id and f.status is distinct from 'completed')
    )
  );

-- 6. A coupon counts once per fiche, and its amount goes back on the gift card
--    when the redemption disappears (the fiche was deleted).
create unique index if not exists coupon_redemptions_coupon_fiche_key
  on public.coupon_redemptions (coupon_id, fiche_id);

create or replace function public.fn_return_gift_card_balance()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  update public.coupons
     set remaining_value = least(original_value, coalesce(remaining_value, 0) + old.amount_applied)
   where id = old.coupon_id and kind = 'gift_card';
  return null;
end;
$$;

drop trigger if exists trg_return_gift_card_balance on public.coupon_redemptions;
create trigger trg_return_gift_card_balance
  after delete on public.coupon_redemptions
  for each row execute function public.fn_return_gift_card_balance();

-- 7. Create or edit a fiche with its lines, all or nothing. Runs with the
--    caller's permissions, so the row policies decide what is allowed.
--    Lines with an id are updated, lines without one are added, and only the
--    ids listed as removed are deleted: a line another device added meanwhile
--    is left alone.
create or replace function public.save_fiche(
  p_fiche_id            uuid,
  p_fiche               jsonb,
  p_services            jsonb,
  p_products            jsonb,
  p_removed_service_ids uuid[] default '{}',
  p_removed_product_ids uuid[] default '{}',
  p_reason              text   default null
)
returns jsonb
language plpgsql
security invoker
set search_path to 'public', 'pg_temp'
as $$
declare
  v_salon  uuid := public.get_user_salon_id();
  v_fiche  public.fiches;
  v_line   jsonb;
  v_count  integer;
begin
  if v_salon is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  -- An update may carry only the fields that changed.
  if (p_fiche_id is null or p_fiche ? 'client_id') and not exists (
    select 1 from public.clients c where c.id = (p_fiche ->> 'client_id')::uuid and c.salon_id = v_salon
  ) then
    raise exception 'client_not_found' using errcode = 'P0001';
  end if;

  if p_fiche_id is null then
    insert into public.fiches (salon_id, client_id, datetime, status, note, total_override, miscela, tecnica)
    values (
      v_salon,
      (p_fiche ->> 'client_id')::uuid,
      (p_fiche ->> 'datetime')::timestamptz,
      'created',
      p_fiche ->> 'note',
      (p_fiche ->> 'total_override')::numeric,
      p_fiche ->> 'miscela',
      p_fiche ->> 'tecnica'
    )
    returning * into v_fiche;
  else
    -- Checks the salon, applies the change and writes the history row.
    v_fiche := public.update_fiche_with_audit(p_fiche_id, p_fiche, p_reason);
  end if;

  if cardinality(p_removed_service_ids) > 0 then
    perform 1 from public.fiche_services where id = any (p_removed_service_ids) and fiche_id = v_fiche.id;
    get diagnostics v_count = row_count;
    delete from public.fiche_services where id = any (p_removed_service_ids) and fiche_id = v_fiche.id;
    if not found and v_count > 0 then
      raise exception 'line_delete_denied' using errcode = '42501';
    end if;
  end if;
  if cardinality(p_removed_product_ids) > 0 then
    perform 1 from public.fiche_products where id = any (p_removed_product_ids) and fiche_id = v_fiche.id;
    get diagnostics v_count = row_count;
    delete from public.fiche_products where id = any (p_removed_product_ids) and fiche_id = v_fiche.id;
    if not found and v_count > 0 then
      raise exception 'line_delete_denied' using errcode = '42501';
    end if;
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(p_services, '[]'::jsonb)) loop
    if v_line ->> 'id' is not null then
      update public.fiche_services set
        name           = v_line ->> 'name',
        operator_id    = (v_line ->> 'operator_id')::uuid,
        start_time     = (v_line ->> 'start_time')::timestamptz,
        end_time       = (v_line ->> 'end_time')::timestamptz,
        duration       = (v_line ->> 'duration')::integer,
        list_price     = (v_line ->> 'list_price')::numeric,
        final_price    = (v_line ->> 'final_price')::numeric,
        abbonamento_id = (v_line ->> 'abbonamento_id')::uuid
      where id = (v_line ->> 'id')::uuid and fiche_id = v_fiche.id;
      if not found then
        raise exception 'line_missing' using errcode = 'P0001';
      end if;
    else
      insert into public.fiche_services
        (salon_id, fiche_id, service_id, name, operator_id, start_time, end_time, duration, list_price, final_price, abbonamento_id)
      values (
        v_salon, v_fiche.id,
        (v_line ->> 'service_id')::uuid,
        v_line ->> 'name',
        (v_line ->> 'operator_id')::uuid,
        (v_line ->> 'start_time')::timestamptz,
        (v_line ->> 'end_time')::timestamptz,
        (v_line ->> 'duration')::integer,
        (v_line ->> 'list_price')::numeric,
        (v_line ->> 'final_price')::numeric,
        (v_line ->> 'abbonamento_id')::uuid
      );
    end if;
  end loop;

  for v_line in select value from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) loop
    if v_line ->> 'id' is not null then
      update public.fiche_products set
        quantity    = (v_line ->> 'quantity')::integer,
        final_price = (v_line ->> 'final_price')::numeric
      where id = (v_line ->> 'id')::uuid and fiche_id = v_fiche.id;
      if not found then
        raise exception 'line_missing' using errcode = 'P0001';
      end if;
    else
      insert into public.fiche_products (salon_id, fiche_id, product_id, quantity, list_price, final_price)
      values (
        v_salon, v_fiche.id,
        (v_line ->> 'product_id')::uuid,
        (v_line ->> 'quantity')::integer,
        (v_line ->> 'list_price')::numeric,
        (v_line ->> 'final_price')::numeric
      );
    end if;
  end loop;

  return jsonb_build_object(
    'fiche',    to_jsonb(v_fiche),
    'services', coalesce((select jsonb_agg(to_jsonb(s) order by s.start_time) from public.fiche_services s where s.fiche_id = v_fiche.id), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(to_jsonb(p)) from public.fiche_products p where p.fiche_id = v_fiche.id), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.save_fiche(uuid, jsonb, jsonb, jsonb, uuid[], uuid[], text) from public, anon;
grant execute on function public.save_fiche(uuid, jsonb, jsonb, jsonb, uuid[], uuid[], text) to authenticated;

-- 8. Close a fiche: coupons, payments and status together. The row lock makes a
--    second device wait and then get 'already_closed'.
create or replace function public.close_fiche(
  p_fiche_id       uuid,
  p_payments       jsonb,
  p_coupons        jsonb   default '[]'::jsonb,
  p_revenue_date   date    default null,
  p_receipt_issued boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_caller    uuid := auth.uid();
  v_salon     uuid := public.get_user_salon_id();
  v_fiche     public.fiches;
  v_coupon    public.coupons;
  v_item      jsonb;
  v_amount    numeric;
  v_remaining numeric;
  v_total     numeric;
  v_paid      numeric := 0;
begin
  if v_caller is null or v_salon is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_fiche from public.fiches where id = p_fiche_id and salon_id = v_salon for update;
  if not found then
    raise exception 'fiche_not_found' using errcode = 'P0001';
  end if;
  if v_fiche.status = 'completed' then
    raise exception 'already_closed' using errcode = 'P0001';
  end if;
  if v_fiche.status = 'cancelled' then
    raise exception 'fiche_cancelled' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_coupons, '[]'::jsonb)) loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    if v_amount is null or v_amount <= 0 then
      raise exception 'coupon_not_valid' using errcode = 'P0001';
    end if;

    select * into v_coupon
      from public.coupons
     where id = (v_item ->> 'coupon_id')::uuid and salon_id = v_salon
       for update;
    if not found
       or v_coupon.recipient_client_id is distinct from v_fiche.client_id
       or not v_coupon.is_active
       or now() < v_coupon.valid_from
       or now() > v_coupon.valid_until then
      raise exception 'coupon_not_valid' using errcode = 'P0001';
    end if;

    v_remaining := null;
    if v_coupon.kind = 'gift_card' then
      v_remaining := round(coalesce(v_coupon.remaining_value, 0) - v_amount, 2);
      if v_remaining < 0 then
        raise exception 'coupon_balance' using errcode = 'P0001';
      end if;
      update public.coupons set remaining_value = v_remaining where id = v_coupon.id;
    end if;

    insert into public.coupon_redemptions (coupon_id, fiche_id, salon_id, amount_applied, remaining_after, applied_by)
    values (v_coupon.id, v_fiche.id, v_salon, v_amount, v_remaining, v_caller);
  end loop;

  -- What the client owes: the agreed total (or the sum of the lines) minus the
  -- coupons, the same reading as bilancio().
  v_total := coalesce(
    v_fiche.total_override,
    coalesce((select sum(s.final_price) from public.fiche_services s where s.fiche_id = v_fiche.id), 0)
    + coalesce((select sum(p.final_price) from public.fiche_products p where p.fiche_id = v_fiche.id), 0)
  ) - coalesce((select sum(r.amount_applied) from public.coupon_redemptions r where r.fiche_id = v_fiche.id), 0);
  v_total := greatest(0, round(v_total, 2));

  for v_item in select value from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    insert into public.fiche_payments (fiche_id, salon_id, method, amount)
    values (v_fiche.id, v_salon, v_item ->> 'method', v_amount);
    v_paid := v_paid + v_amount;
  end loop;
  if v_paid <> v_total then
    raise exception 'total_mismatch' using errcode = 'P0001';
  end if;

  v_fiche := public.update_fiche_with_audit(
    v_fiche.id,
    jsonb_build_object('status', 'completed', 'revenue_date', p_revenue_date, 'receipt_issued', p_receipt_issued)
  );

  return jsonb_build_object(
    'fiche',       to_jsonb(v_fiche),
    'payments',    coalesce((select jsonb_agg(to_jsonb(p)) from public.fiche_payments p where p.fiche_id = v_fiche.id), '[]'::jsonb),
    'redemptions', coalesce((select jsonb_agg(to_jsonb(r)) from public.coupon_redemptions r where r.fiche_id = v_fiche.id), '[]'::jsonb),
    'coupons',     coalesce((select jsonb_agg(to_jsonb(c)) from public.coupons c
                              where c.id in (select r.coupon_id from public.coupon_redemptions r where r.fiche_id = v_fiche.id)), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.close_fiche(uuid, jsonb, jsonb, date, boolean) from public, anon;
grant execute on function public.close_fiche(uuid, jsonb, jsonb, date, boolean) to authenticated;

-- 9. The app already listens to these tables; they were never published.
do $$
declare t text;
begin
  foreach t in array array['fiche_products', 'fiche_payments', 'coupon_redemptions', 'fiche_edits', 'notifications', 'salon_closures'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
