-- Birthday notifications in the bell.
--
-- Every morning /api/cron/birthday-notifications calls notify_birthdays(),
-- which writes one notification per client with a birthday that day, for each
-- member of the salon who has not turned them off in Impostazioni > Notifiche
-- (profiles.preferences.notifications.birthdays = false).
--
-- The id is derived from recipient, client and day, so a second run on the
-- same day adds nothing. A birthday stays in the bell for three days (a salon
-- closed on Sunday and Monday still sees both on Tuesday), then it is removed,
-- so old ones never push booking requests out of the list.

create or replace function public.notify_birthdays(
  p_day date default (now() at time zone 'Europe/Rome')::date
)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  v_added integer;
begin
  delete from notifications
   where type = 'client.birthday'
     and created_at < (p_day - 2)::timestamp at time zone 'Europe/Rome';

  insert into notifications (id, salon_id, user_id, type, title, link)
  select md5(concat_ws('/', 'client.birthday', m.user_id, c.id, to_char(p_day, 'YYYY-MM-DD')))::uuid,
         c.salon_id,
         m.user_id,
         'client.birthday',
         'Compleanno di ' || trim(concat_ws(' ', c."firstName", c."lastName")),
         '/admin/clienti/' || c.id
    from clients c
    join user_salon_memberships m on m.salon_id = c.salon_id
    left join profiles p on p.id = m.user_id
   where c.archived_at is null
     and to_char(c."birthDate", 'MM-DD') in (
           to_char(p_day, 'MM-DD'),
           -- 29 February is celebrated on the 28th in a common year.
           case when to_char(p_day, 'MM-DD') = '02-28' and to_char(p_day + 1, 'MM-DD') = '03-01'
                then '02-29' end
         )
     -- Compared as text: an unexpected value must not stop the run for every salon.
     and coalesce(p.preferences #>> '{notifications,birthdays}', 'true') <> 'false'
  on conflict (id) do nothing;

  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

revoke execute on function public.notify_birthdays(date) from public, anon, authenticated;
grant execute on function public.notify_birthdays(date) to service_role;
