-- WhatsApp messages: 100 included per month on every plan, plus packs that
-- never expire.
--
-- Replaces the single balance of May 2026 (salons.whatsapp_credits, default
-- 300, reset at each renewal) with two:
--   whatsapp_included_credits  the month's allowance (100), renewed on the
--                              first use in a new calendar month (Europe/Rome)
--   whatsapp_credits           bought in packs (250, 600, 1,500), never reset
-- A message uses an included credit first, then a bought one.
--
-- No salon had used or bought any credit (whatsapp_credit_transactions was
-- empty), so every bought balance starts at 0.
--
-- The allowance is renewed lazily in consume_whatsapp_credit(); readers use
-- whatsapp_included_balance() so they see 100 at the start of a month even
-- before the first message of that month.

alter table public.salons
  add column if not exists whatsapp_included_credits integer not null default 100,
  add column if not exists whatsapp_included_month date not null
    default (date_trunc('month', now() at time zone 'Europe/Rome'))::date;

alter table public.salons alter column whatsapp_credits set default 0;
update public.salons set whatsapp_credits = 0;

comment on column public.salons.whatsapp_credits is
  'WhatsApp credits bought in packs. They never expire; used after the monthly allowance.';
comment on column public.salons.whatsapp_included_credits is
  'What is left of the monthly WhatsApp allowance in whatsapp_included_month.';
comment on column public.salons.whatsapp_included_month is
  'First day of the month whatsapp_included_credits refers to (Europe/Rome).';

alter table public.whatsapp_credit_transactions
  add column if not exists bucket text check (bucket in ('included', 'purchased'));

comment on column public.whatsapp_credit_transactions.balance_after is
  'Included plus bought credits after this transaction.';

create or replace function public.whatsapp_included_allowance()
returns integer
language sql
immutable
as $$ select 100 $$;

-- Included credits a salon has right now, counting the renewal of a new month.
create or replace function public.whatsapp_included_balance(p_included integer, p_month date)
returns integer
language sql
stable
set timezone = 'Europe/Rome'
as $$
  select case
    when p_month < date_trunc('month', now())::date then public.whatsapp_included_allowance()
    else p_included
  end
$$;

create or replace function public.consume_whatsapp_credit(p_salon_id uuid, p_fiche_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
set timezone = 'Europe/Rome'
as $$
declare
  v_month     date := date_trunc('month', now())::date;
  v_included  integer;
  v_purchased integer;
  v_inc_month date;
  v_bucket    text;
begin
  select whatsapp_included_credits, whatsapp_credits, whatsapp_included_month
    into v_included, v_purchased, v_inc_month
    from public.salons
   where id = p_salon_id
   for update;
  if not found then
    return null;
  end if;

  if v_inc_month < v_month then
    v_included := public.whatsapp_included_allowance();
    v_inc_month := v_month;
  end if;

  if v_included > 0 then
    v_included := v_included - 1;
    v_bucket := 'included';
  elsif v_purchased > 0 then
    v_purchased := v_purchased - 1;
    v_bucket := 'purchased';
  else
    return null;
  end if;

  update public.salons
     set whatsapp_included_credits = v_included,
         whatsapp_included_month   = v_inc_month,
         whatsapp_credits          = v_purchased
   where id = p_salon_id;

  insert into public.whatsapp_credit_transactions
    (salon_id, delta, reason, balance_after, fiche_id, bucket)
  values
    (p_salon_id, -1, 'usage', v_included + v_purchased, p_fiche_id, v_bucket);

  return v_included + v_purchased;
end;
$$;

-- Gives back the credit of a message that failed, to the balance it came from.
-- An included credit from a past month is not given back (that allowance is gone).
create or replace function public.refund_whatsapp_credit(p_salon_id uuid, p_fiche_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
set timezone = 'Europe/Rome'
as $$
declare
  v_bucket  text;
  v_used_at timestamptz;
  v_total   integer;
begin
  select bucket, created_at into v_bucket, v_used_at
    from public.whatsapp_credit_transactions
   where salon_id = p_salon_id and fiche_id = p_fiche_id and reason = 'usage'
   order by created_at desc
   limit 1;
  if not found then
    return null;
  end if;

  if v_bucket = 'purchased' then
    update public.salons set whatsapp_credits = whatsapp_credits + 1 where id = p_salon_id;
  elsif date_trunc('month', v_used_at)::date = date_trunc('month', now())::date then
    update public.salons
       set whatsapp_included_credits = whatsapp_included_credits + 1
     where id = p_salon_id and whatsapp_included_month = date_trunc('month', now())::date;
  else
    return null;
  end if;

  select public.whatsapp_included_balance(whatsapp_included_credits, whatsapp_included_month) + whatsapp_credits
    into v_total
    from public.salons where id = p_salon_id;

  insert into public.whatsapp_credit_transactions
    (salon_id, delta, reason, balance_after, fiche_id, bucket)
  values
    (p_salon_id, 1, 'refund', v_total, p_fiche_id, v_bucket);

  return v_total;
end;
$$;

-- Adds a bought pack. Idempotent on the Stripe Checkout session id: a webhook
-- delivered twice grants once.
create or replace function public.grant_whatsapp_topup(p_salon_id uuid, p_credits integer, p_session_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer;
begin
  begin
    insert into public.whatsapp_credit_transactions
      (salon_id, delta, reason, balance_after, stripe_session_id, bucket)
    values
      (p_salon_id, p_credits, 'topup', 0, p_session_id, 'purchased');
  exception when unique_violation then
    return null;
  end;

  update public.salons
     set whatsapp_credits = whatsapp_credits + p_credits
   where id = p_salon_id
  returning public.whatsapp_included_balance(whatsapp_included_credits, whatsapp_included_month) + whatsapp_credits
    into v_total;

  update public.whatsapp_credit_transactions
     set balance_after = v_total
   where stripe_session_id = p_session_id;

  return v_total;
end;
$$;

revoke execute on function public.consume_whatsapp_credit(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.refund_whatsapp_credit(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.grant_whatsapp_topup(uuid, integer, text) from public, anon, authenticated;
