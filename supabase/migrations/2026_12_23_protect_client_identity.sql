-- A client's login link and contacts are written only by the server
-- (/api/clients, service role), which keeps them in step with auth.users.
-- Browser writes run as `authenticated` and must not touch them:
--   * the client page used to save its whole stale copy after adding a contact,
--     wiping the email/phone the server had just stored;
--   * a staff member could point clients.user_id at someone else's login, or
--     blank the email, to get /api/clients to change that person's login.
-- The columns are kept as they are instead of raising, because the page sends
-- them along with every other field.
create or replace function public.protect_client_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Security invoker on purpose: current_user is the API role for browser
  -- writes, and the owner for service-role calls and security definer functions.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.user_id := null;
  else
    new.user_id       := old.user_id;
    new.email         := old.email;
    new."phonePrefix" := old."phonePrefix";
    new."phoneNumber" := old."phoneNumber";
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_client_identity() from public, anon, authenticated;

drop trigger if exists protect_client_identity on public.clients;
create trigger protect_client_identity
  before insert or update on public.clients
  for each row execute function public.protect_client_identity();
