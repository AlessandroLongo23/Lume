-- Salon media: the photos the client app shows (service and product photos,
-- operator portraits, the salon cover).
--
-- Files live in the public bucket 'salon-media' under <salon_id>/<kind>/…, and
-- the full public URL is stored on the row (services."imageUrl",
-- products."imageUrl", operators.avatar_url, salons.cover_url).
-- Every write goes through /api/settings/media with the service role, which
-- checks the caller's salon and role, so the bucket has no write policies for
-- authenticated users. Reads are public: the URLs are shown in the client app.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('salon-media', 'salon-media', true, 5242880, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- One photo per person: an operator linked to a login shows the same image as
-- that user's profile. /api/preferences already mirrors profile → operator on
-- every change; this fills operators created before that mirror existed.
update public.operators o
   set avatar_url = p.avatar_url
  from public.profiles p
 where o.user_id = p.id
   and o.avatar_url is null
   and p.avatar_url is not null;
