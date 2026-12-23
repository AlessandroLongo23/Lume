-- Whether the salon issued the fiscal receipt (scontrino / documento
-- commerciale) for a closed fiche.
--
-- Lume does not talk to the cash register yet: the salon keys the total into
-- its own registratore telematico. The closing dialog has a "Scontrino emesso"
-- checkbox, and the Fiches page lists the closed fiches still without one, so
-- the owner can catch them at the end of the day.
--
--   null  = closed before this column existed, not tracked
--   false = closed without the receipt marked
--   true  = receipt issued
--
-- update_fiche_with_audit accepts the new field so the change is audited.
-- The function is patched from its live definition: each replacement must
-- match exactly once, otherwise the migration aborts and nothing changes.

alter table public.fiches add column if not exists receipt_issued boolean;

comment on column public.fiches.receipt_issued is
  'Fiscal receipt issued for a closed fiche. Null: closed before 21 Dec 2026, not tracked.';

create or replace function pg_temp.patch(p_def text, p_from text, p_to text)
returns text language plpgsql as $$
begin
  if p_def !~ p_from then
    raise exception 'receipt_issued migration: pattern not found: %', p_from;
  end if;
  return regexp_replace(p_def, p_from, p_to);
end $$;

do $migration$
declare
  d text;
begin
  d := pg_get_functiondef('public.update_fiche_with_audit(uuid,jsonb,text)'::regprocedure);
  d := pg_temp.patch(d, '''paid'',''revenue_date''', '''paid'',''revenue_date'',''receipt_issued''');
  d := pg_temp.patch(d, 'else revenue_date end,',
                     E'else revenue_date end,\n    receipt_issued = case when p_patch ? ''receipt_issued'' then (p_patch ->> ''receipt_issued'')::boolean else receipt_issued end,');
  execute d;
end
$migration$;
