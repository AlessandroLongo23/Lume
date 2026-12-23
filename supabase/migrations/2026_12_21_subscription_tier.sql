-- Plans priced by operator count.
--
-- A salon's plan is one of three tiers (src/lib/stripe/tiers.ts):
--   small  = 1-3 active operators
--   medium = 4-7 active operators
--   large  = 8+  active operators
-- An active operator is one with archived_at null.
--
-- subscription_tier is the tier the salon pays for. The Stripe webhook and the
-- change-tier route write it from the subscription's price lookup key. It is
-- null during the trial and for subscriptions on the legacy single price; a
-- null tier sets no limit.
--
-- The trigger is the backstop behind the UI and the API: a paying salon
-- cannot get more active operators than its tier allows, whichever path
-- inserts or restores the row (operators API, imports, SQL).

alter table public.salons
  add column if not exists subscription_tier text
  check (subscription_tier in ('small', 'medium', 'large'));

comment on column public.salons.subscription_tier is
  'Tier the salon pays for (small 1-3, medium 4-7, large 8+ active operators). Null: trial or legacy price, no operator limit.';

create or replace function public.operator_tier_limit(p_tier text)
returns integer
language sql
immutable
as $$
  select case p_tier when 'small' then 3 when 'medium' then 7 else null end;
$$;

create or replace function public.enforce_operator_tier_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier  text;
  v_limit integer;
  v_count integer;
begin
  -- Only a row becoming active can push the count up.
  if new.archived_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.archived_at is null then
    return new;
  end if;

  select s.subscription_tier
    into v_tier
    from public.salons s
   where s.id = new.salon_id
     and s.stripe_subscription_id is not null;

  v_limit := public.operator_tier_limit(v_tier);
  if v_limit is null then
    return new;
  end if;

  select count(*)
    into v_count
    from public.operators o
   where o.salon_id = new.salon_id
     and o.archived_at is null
     and o.id <> new.id;

  if v_count + 1 > v_limit then
    raise exception 'operator_limit_reached'
      using errcode = 'P0001',
            detail  = format('tier=%s limit=%s', v_tier, v_limit),
            hint    = 'Passa a un piano con piu operatori.';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_operator_tier_limit() from public, anon, authenticated;

drop trigger if exists operators_enforce_tier_limit on public.operators;
create trigger operators_enforce_tier_limit
  before insert or update of archived_at on public.operators
  for each row execute function public.enforce_operator_tier_limit();
