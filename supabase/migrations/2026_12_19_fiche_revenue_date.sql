-- The day a closed fiche's revenue counts on.
--
-- A fiche closed on a later day than its appointment (a daughter's appointment
-- paid by her mother the next month) can book its revenue on the appointment
-- day or on the day it was closed. The closing dialog asks; null means the
-- appointment day, which is what every fiche did before this column.
--
-- Revenue reports (bilancio, statistiche, statistiche_andamento) now place a
-- completed fiche on coalesce(revenue_date, appointment day in Europe/Rome).
-- update_fiche_with_audit accepts the new field so the change is audited.
--
-- The functions are patched from their live definitions: each replacement
-- must match exactly once, otherwise the migration aborts and nothing changes.

alter table public.fiches add column if not exists revenue_date date;

comment on column public.fiches.revenue_date is
  'Day the revenue of a completed fiche counts on in reports. Null = the appointment day (datetime in Europe/Rome).';

create or replace function pg_temp.patch(p_def text, p_from text, p_to text)
returns text language plpgsql as $$
begin
  if p_def !~ p_from then
    raise exception 'revenue_date migration: pattern not found: %', p_from;
  end if;
  return regexp_replace(p_def, p_from, p_to);
end $$;

do $migration$
declare
  v_day constant text := 'coalesce(f.revenue_date, (f.datetime at time zone ''Europe/Rome'')::date)';
  d text;
begin
  -- bilancio: the day of each revenue line, and the period filter.
  d := pg_get_functiondef('public.bilancio(date,date,uuid)'::regprocedure);
  d := pg_temp.patch(d, '\(f\.datetime at time zone ''Europe/Rome''\)::date as giorno', v_day || ' as giorno');
  d := pg_temp.patch(d, 'and \(f\.datetime at time zone ''Europe/Rome''\)::date between p_from and p_to',
                     'and ' || v_day || ' between p_from and p_to');
  execute d;

  -- statistiche: which fiches fall in the period. The weekday chart keeps
  -- counting visits on the appointment day.
  d := pg_get_functiondef('public.statistiche(date,date,uuid)'::regprocedure);
  d := pg_temp.patch(d, 'and f\.datetime >= v_start\s+and f\.datetime <\s+v_end',
                     'and ' || v_day || ' between p_from and p_to');
  execute d;

  -- statistiche_andamento: the month of each fiche, and the window start.
  d := pg_get_functiondef('public.statistiche_andamento(integer,uuid)'::regprocedure);
  d := pg_temp.patch(d, 'to_char\(f\.datetime at time zone ''Europe/Rome'', ''YYYY-MM''\) as mese',
                     'to_char(' || v_day || ', ''YYYY-MM'') as mese');
  d := pg_temp.patch(d, 'and f\.datetime >= \(v_primo::timestamp at time zone ''Europe/Rome''\)',
                     'and ' || v_day || ' >= v_primo');
  execute d;

  -- update_fiche_with_audit: accept and apply revenue_date.
  d := pg_get_functiondef('public.update_fiche_with_audit(uuid,jsonb,text)'::regprocedure);
  d := pg_temp.patch(d, '''tecnica'',''paid''', '''tecnica'',''paid'',''revenue_date''');
  d := pg_temp.patch(d, 'else paid end,',
                     E'else paid end,\n    revenue_date   = case when p_patch ? ''revenue_date'' then (p_patch ->> ''revenue_date'')::date else revenue_date end,');
  execute d;
end
$migration$;
