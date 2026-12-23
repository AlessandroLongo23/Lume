-- create_online_booking() calls gen_random_bytes(), which lives in the
-- `extensions` schema (pgcrypto). The function's search_path did not include it,
-- so every public booking failed with "function gen_random_bytes(integer) does
-- not exist". Only the search_path changes; the body stays the same.
alter function public.create_online_booking(
  uuid, uuid, uuid, timestamptz, text, text, text, text, text, text
) set search_path = public, extensions, pg_temp;
