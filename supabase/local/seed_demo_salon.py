#!/usr/bin/env python3
"""Copy the production demo tenant ("Test Salone Demo", is_test) into the LOCAL database.

    python3 -I supabase/local/seed_demo_salon.py

Reads production read-only (Management API, `read_only: true`) for that one
salon_id only; every other salon is left alone. Staff accounts referenced by
the rows are recreated locally as placeholder users (staff-N@lume.local,
password "lume-local") with the same ids, so the admin app can sign in.
Then adds three app-test clients with fixed phone numbers that match
[auth.sms.test_otp] in supabase/config.toml.
"""
import json, os, subprocess, sys, urllib.request, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export_schema import q  # noqa: E402  (read-only production query)

SALON = '984686e9-9765-40d2-aeb9-c62fbbd64e17'
CONTAINER = 'supabase_db_lume'
SKIP = {'activity_log', 'notifications', 'feedback_entries', 'feedback_comments', 'feedback_upvotes',
        'import_jobs', 'onboarding_imports', 'super_admin_impersonation', 'data_subject_requests',
        'legal_acceptances', 'prospects', 'subscription_cancellations', 'whatsapp_credit_transactions',
        'referral_credits', 'pending_membership_invites', 'client_app_invites'}


def psql(sql):
    r = subprocess.run(['docker', 'exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-q', '-t', '-A',
                        '-v', 'ON_ERROR_STOP=1'], input=sql, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)
    return r.stdout


def lit(s):
    return "'" + s.replace("'", "''") + "'"


tables = [r['table_name'] for r in q("""
  select c.table_name from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public' and c.column_name = 'salon_id' and t.table_type = 'BASE TABLE'""")]
tables = ['salons'] + sorted(t for t in tables if t not in SKIP)

# Columns referencing auth.users, per table
auth_cols = {}
for r in q("""select cl.relname tbl, a.attname col from pg_constraint k
              join pg_class cl on cl.oid = k.conrelid join pg_namespace n on n.oid = cl.relnamespace
              join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any(k.conkey)
              where k.contype = 'f' and n.nspname = 'public' and k.confrelid = 'auth.users'::regclass"""):
    auth_cols.setdefault(r['tbl'], []).append(r['col'])

data, user_ids = {}, set()
for t in tables:
    key = 'id' if t == 'salons' else 'salon_id'
    rows = q(f"select coalesce(json_agg(x), '[]') j from public.{t} x where x.{key} = '{SALON}'")[0]['j']
    if isinstance(rows, str):
        rows = json.loads(rows)
    data[t] = rows
    for row in rows:
        for c in auth_cols.get(t, []):
            if row.get(c):
                user_ids.add(row[c])
# profiles of those users (profiles.id = auth user id)
if user_ids:
    ids = ','.join(lit(u) for u in user_ids)
    data['profiles'] = q(f"select coalesce(json_agg(x), '[]') j from public.profiles x where x.id in ({ids})")[0]['j']
    if isinstance(data['profiles'], str):
        data['profiles'] = json.loads(data['profiles'])
print({t: len(r) for t, r in data.items() if r})

sql = ["set session_replication_role = replica;"]
for n, u in enumerate(sorted(user_ids), 1):
    sql.append(f"""insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                   created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token,
                   email_change_token_new, email_change)
                   values ('00000000-0000-0000-0000-000000000000', {lit(u)}, 'authenticated', 'authenticated',
                   'staff-{n}@lume.local', crypt('lume-local', gen_salt('bf')), now(), now(), now(),
                   '{{"provider":"email","providers":["email"]}}', '{{}}', '', '', '', '')
                   on conflict (id) do nothing;""")
    sql.append(f"""insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
                   values (gen_random_uuid(), {lit(u)}, {lit(u)}, 'email',
                   jsonb_build_object('sub', {lit(u)}, 'email', 'staff-{n}@lume.local', 'email_verified', true), now(), now())
                   on conflict do nothing;""")
for t in ['profiles'] + tables:
    rows = data.get(t) or []
    if rows:
        tag = '$seed$'
        sql.append(f"delete from public.{t} where {'id' if t in ('salons', 'profiles') else 'salon_id'} = any(array(select (r->>'{'id' if t in ('salons','profiles') else 'salon_id'}')::uuid from jsonb_array_elements({tag}{json.dumps(rows)}{tag}::jsonb) r));")
        sql.append(f"insert into public.{t} select * from jsonb_populate_recordset(null::public.{t}, {tag}{json.dumps(rows)}{tag}::jsonb);")

# App-test clients: fixed numbers that match [auth.sms.test_otp]
test_clients = [('Giulia', 'Bianchi', '3330000001'), ('Marco', 'Esposito', '3330000002'), ('Sara', 'Conti', '3330000003')]
for first, last, phone in test_clients:
    sql.append(f"""insert into public.clients (id, salon_id, "firstName", "lastName", "phonePrefix", "phoneNumber", can_book_online, email)
                   select gen_random_uuid(), {lit(SALON)}, {lit(first)}, {lit(last)}, '+39', {lit(phone)}, true, null
                   where not exists (select 1 from public.clients where salon_id = {lit(SALON)} and "phoneNumber" = {lit(phone)});""")
sql.append("set session_replication_role = origin;")
psql('\n'.join(sql))

# Give Giulia a history: move a handful of existing past and future appointments onto her.
psql(f"""
with g as (select id from public.clients where salon_id = {lit(SALON)} and "phoneNumber" = '3330000001'),
past as (select f.id from public.fiches f where f.salon_id = {lit(SALON)} and f.datetime < now() and f.status = 'completed'
         order by f.datetime desc limit 6),
fut as (select f.id from public.fiches f where f.salon_id = {lit(SALON)} and f.datetime > now()
          and f.status in ('created','pending_approval') order by f.datetime limit 2)
update public.fiches set client_id = (select id from g) where id in (select id from past union select id from fut);
""")
print(psql(f"""select "firstName", (select count(*) from public.fiches f where f.client_id = c.id) from public.clients c
              where salon_id = {lit(SALON)} and "phoneNumber" like '333000000%' order by 1"""))
staff = psql("select email from auth.users where email like 'staff-%@lume.local' order by email")
print('local staff logins (password lume-local):', staff.split())
