-- A moved appointment gets a new reminder.
--
-- reminder_sent_at marks a fiche as already reminded. When the appointment
-- moved to another time after the reminder had left, the client kept the old
-- time and nothing was sent for the new one. Moving a fiche now clears the
-- reminder's outcome and the client's "Confermo", which was for the old time.
--
-- reminder_token stays: the "Disdici" link of the first message keeps working,
-- and the next reminder carries the same one.

create or replace function public.reset_reminder_on_move()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  if new.datetime is distinct from old.datetime then
    new.reminder_sent_at    := null;
    new.reminder_channel    := null;
    new.reminder_status     := null;
    new.reminder_message_id := null;
    new.reminder_error      := null;
    new.client_confirmed_at := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.reset_reminder_on_move() from public, anon, authenticated;

drop trigger if exists fiches_reset_reminder on public.fiches;
create trigger fiches_reset_reminder
  before update of datetime on public.fiches
  for each row execute function public.reset_reminder_on_move();
