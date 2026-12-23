-- Keeps the demo salon's data around today's date.
--
-- The demo salon's history was generated once (January to October 2026), so a
-- prospect opening the calendar today saw an empty week. demo_roll_forward()
-- runs daily from the /api/cron/demo-refresh route and:
--
--   1. Shifts every dated row of the salon forward by whole weeks, so the last
--      completed appointment falls in the past week. Whole weeks keep each
--      appointment on its weekday (no Sunday appointments for a salon closed
--      on Sunday).
--   2. Deletes appointments still "created" or "pending_approval" in the past
--      (the clones of earlier runs that the prospect never closed) and any
--      completed one after the last busy day.
--   3. Fills the days between the last completed appointment and today with
--      completed copies of the same weekday one week earlier (with payments).
--   4. Fills today and the next 13 days with open ("created") copies of the
--      same weekday two weeks earlier, without payments.
--
-- Copies leave products out (fiche_products would move stock) and drop
-- abbonamento redemptions. The function refuses any salon not flagged is_test.
-- It runs in Europe/Rome time so "+ 7 days" keeps the wall-clock hour across a
-- daylight-saving change.

create or replace function public.demo_roll_forward(p_salon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
set timezone = 'Europe/Rome'
as $$
declare
  v_is_test  boolean;
  v_today    date := current_date;
  v_last     date;
  v_shift    integer := 0;
  v_deleted  integer := 0;
  v_cloned   integer := 0;
  v_day      date;
  v_n        integer;
begin
  select is_test into v_is_test from public.salons where id = p_salon_id;
  if not coalesce(v_is_test, false) then
    raise exception 'demo_roll_forward: salon % is not a test salon', p_salon_id;
  end if;

  -- 1. Shift by whole weeks. The anchor is the last day with a normal volume
  --    (5+ completed appointments), so a stray fiche closed months later does
  --    not count as "the last day".
  select max(d) into v_last
    from (
      select datetime::date as d
        from public.fiches
       where salon_id = p_salon_id and status = 'completed'
       group by 1
      having count(*) >= 5
    ) busy_days;
  if v_last is null then
    return jsonb_build_object('skipped', 'no completed fiches');
  end if;

  v_shift := floor(((v_today - 1) - v_last) / 7.0)::integer * 7;
  if v_shift > 0 then
    update public.fiches
       set datetime = datetime + make_interval(days => v_shift),
           revenue_date = revenue_date + v_shift
     where salon_id = p_salon_id;
    update public.fiche_services
       set start_time = start_time + make_interval(days => v_shift),
           end_time   = end_time   + make_interval(days => v_shift)
     where salon_id = p_salon_id;
    update public.fiche_payments
       set created_at = created_at + make_interval(days => v_shift)
     where salon_id = p_salon_id;
    update public.spese set data = data + v_shift where salon_id = p_salon_id;
    update public.operator_unavailabilities
       set start_at = start_at + make_interval(days => v_shift),
           end_at   = end_at   + make_interval(days => v_shift)
     where salon_id = p_salon_id;
    update public.orders set datetime = datetime + make_interval(days => v_shift) where salon_id = p_salon_id;
    update public.abbonamenti
       set valid_from = valid_from + v_shift,
           valid_until = valid_until + v_shift
     where salon_id = p_salon_id;
    update public.coupons
       set valid_from = valid_from + make_interval(days => v_shift),
           valid_until = valid_until + make_interval(days => v_shift)
     where salon_id = p_salon_id;
    update public.coupon_redemptions
       set applied_at = applied_at + make_interval(days => v_shift)
     where salon_id = p_salon_id;
    update public.salon_closures
       set starts_on = starts_on + v_shift,
           ends_on   = ends_on   + v_shift
     where salon_id = p_salon_id;
    v_last := v_last + v_shift;
  end if;

  -- 2. Open appointments left in the past, and stray completed ones the shift
  --    carried past today.
  create temp table if not exists _demo_stale (id uuid primary key) on commit drop;
  truncate _demo_stale;
  insert into _demo_stale
  select id from public.fiches
   where salon_id = p_salon_id
     and (
       (status in ('created', 'pending_approval') and datetime::date < v_today)
       or (status = 'completed' and datetime::date > v_last)
     );
  delete from public.fiche_services where fiche_id in (select id from _demo_stale);
  delete from public.fiche_payments where fiche_id in (select id from _demo_stale);
  delete from public.fiches where id in (select id from _demo_stale);
  get diagnostics v_deleted = row_count;

  -- 3 and 4. Copy a source weekday onto each empty day.
  create temp table if not exists _demo_map (src uuid primary key, dst uuid not null) on commit drop;

  for v_day in select generate_series(v_last + 1, v_today + 13, interval '1 day')::date loop
    if exists (
      select 1 from public.fiches
       where salon_id = p_salon_id and datetime::date = v_day and status <> 'cancelled'
    ) then
      continue;
    end if;

    truncate _demo_map;
    insert into _demo_map (src, dst)
    select id, gen_random_uuid()
      from public.fiches
     where salon_id = p_salon_id
       and status = 'completed'
       and datetime::date = v_day - case when v_day < v_today then 7 else 14 end;

    insert into public.fiches
      (id, datetime, client_id, paid, salon_id, note, status, miscela, tecnica, booking_source)
    select m.dst,
           f.datetime + make_interval(days => v_day - f.datetime::date),
           f.client_id,
           v_day < v_today and f.paid,
           p_salon_id,
           f.note,
           case when v_day < v_today then 'completed' else 'created' end,
           f.miscela,
           f.tecnica,
           f.booking_source
      from _demo_map m
      join public.fiches f on f.id = m.src;
    get diagnostics v_n = row_count;
    v_cloned := v_cloned + v_n;

    insert into public.fiche_services
      (operator_id, service_id, start_time, end_time, fiche_id, salon_id, duration, list_price, final_price, name)
    select s.operator_id, s.service_id,
           s.start_time + make_interval(days => v_day - s.start_time::date),
           s.end_time   + make_interval(days => v_day - s.start_time::date),
           m.dst, p_salon_id, s.duration, s.list_price, s.final_price, s.name
      from _demo_map m
      join public.fiche_services s on s.fiche_id = m.src;

    if v_day < v_today then
      insert into public.fiche_payments (fiche_id, salon_id, method, amount, created_at)
      select m.dst, p_salon_id, p.method, p.amount,
             p.created_at + make_interval(days => v_day - p.created_at::date)
        from _demo_map m
        join public.fiche_payments p on p.fiche_id = m.src;
    end if;
  end loop;

  return jsonb_build_object('shift_days', v_shift, 'deleted', v_deleted, 'cloned', v_cloned);
end;
$$;

revoke execute on function public.demo_roll_forward(uuid) from public, anon, authenticated;
