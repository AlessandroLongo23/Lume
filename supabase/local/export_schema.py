#!/usr/bin/env python3
"""Export the production `public` schema as DDL, read-only.

Runs SELECT-only catalog queries through the Supabase Management API
(`read_only: true`) with the Supabase CLI's stored login, and writes:
  supabase/local/prod_schema.json   statements in apply order, for restore_schema.py
  supabase/local/prod_schema.sql    the same, readable

No data is read. Used because `supabase db dump` needs the database password.
"""
import base64, json, os, subprocess, sys, urllib.request

REF = 'vfzoyiosnljhdheggqhz'
HERE = os.path.dirname(os.path.abspath(__file__))


def token():
    raw = subprocess.run(['security', 'find-generic-password', '-s', 'Supabase CLI', '-w'],
                         capture_output=True, text=True, check=True).stdout.strip()
    raw = raw.removeprefix('go-keyring-base64:')
    return raw if raw.startswith('sbp_') else base64.b64decode(raw).decode()


TOKEN = token()


def q(sql):
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{REF}/database/query',
        data=json.dumps({'query': sql, 'read_only': True}).encode(),
        headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json',
                 'User-Agent': 'schema-export'},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def ident(n):
    return '"' + n.replace('"', '""') + '"'


out = []  # (phase, sql)

# Extensions
for r in q("""select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace
              where e.extname not in ('plpgsql') order by 1"""):
    out.append(('ext', f'create extension if not exists {ident(r["extname"])} with schema {ident(r["nspname"])}'))

# Enums and domains in public
for r in q("""select t.typname, array_to_json(array_agg(e.enumlabel order by e.enumsortorder)) labels
              from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
              where n.nspname = 'public' group by t.typname"""):
    labels = ', '.join("'" + l.replace("'", "''") + "'" for l in r['labels'])
    out.append(('type', f'create type public.{ident(r["typname"])} as enum ({labels})'))

for r in q("""select t.typname, format_type(t.typbasetype, t.typtypmod) base
              from pg_type t join pg_namespace n on n.oid = t.typnamespace
              where n.nspname = 'public' and t.typtype = 'd'"""):
    out.append(('type', f'create domain public.{ident(r["typname"])} as {r["base"]}'))

# Sequences
for r in q("""select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind = 'S'"""):
    out.append(('seq', f'create sequence if not exists public.{ident(r["relname"])}'))

# Tables (columns only; constraints later)
cols = q("""select c.relname tbl, a.attname col, format_type(a.atttypid, a.atttypmod) typ, a.attnotnull nn,
                   pg_get_expr(d.adbin, d.adrelid) def, a.attidentity ident, a.attgenerated gen
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
            left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
            where n.nspname = 'public' and c.relkind in ('r', 'p')
            order by c.relname, a.attnum""")
tables = {}
for r in cols:
    line = f'{ident(r["col"])} {r["typ"]}'
    if r['gen'] == 's':
        line += f' generated always as ({r["def"]}) stored'
    elif r['ident'] in ('a', 'd'):
        line += ' generated ' + ('always' if r['ident'] == 'a' else 'by default') + ' as identity'
    elif r['def'] is not None:
        line += f' default {r["def"]}'
    if r['nn']:
        line += ' not null'
    tables.setdefault(r['tbl'], []).append(line)
for t, lines in tables.items():
    out.append(('table', f'create table public.{ident(t)} (\n  ' + ',\n  '.join(lines) + '\n)'))

# Functions (public, plus user-defined trigger functions elsewhere are out of scope)
for r in q("""select pg_get_functiondef(p.oid) def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prokind in ('f', 'p')
                and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')"""):
    out.append(('func', r['def']))

# Views
for r in q("""select c.relname, c.relkind, pg_get_viewdef(c.oid) def, array_to_string(c.reloptions, ', ') opts
              from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind in ('v', 'm')"""):
    if r['relkind'] == 'm':
        out.append(('view', f'create materialized view public.{ident(r["relname"])} as {r["def"]}'))
    else:
        w = f' with ({r["opts"]})' if r['opts'] else ''
        out.append(('view', f'create or replace view public.{ident(r["relname"])}{w} as {r["def"]}'))

# Constraints: non-FK first, then FK
cons = q("""select c.relname tbl, k.conname, k.contype, pg_get_constraintdef(k.oid) def
            from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') and k.contype in ('p', 'u', 'c', 'x', 'f')
            order by (k.contype = 'f'), c.relname""")
for r in cons:
    out.append(('fk' if r['contype'] == 'f' else 'con',
                f'alter table public.{ident(r["tbl"])} add constraint {ident(r["conname"])} {r["def"]}'))

# Indexes not backing a constraint
for r in q("""select pg_get_indexdef(i.indexrelid) def from pg_index i
              join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public'
                and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid)"""):
    out.append(('index', r['def']))

# Triggers on public tables and on auth.users
for r in q("""select pg_get_triggerdef(t.oid) def from pg_trigger t
              join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
              where not t.tgisinternal and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname = 'users'))"""):
    out.append(('trigger', r['def']))

# RLS and policies
for r in q("""select c.relname, c.relrowsecurity rls, c.relforcerowsecurity force from pg_class c
              join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')"""):
    if r['rls']:
        out.append(('rls', f'alter table public.{ident(r["relname"])} enable row level security'))
    if r['force']:
        out.append(('rls', f'alter table public.{ident(r["relname"])} force row level security'))

for r in q("""select tablename, policyname, permissive, array_to_json(roles) roles, cmd, qual, with_check
              from pg_policies where schemaname = 'public'"""):
    s = f'create policy {ident(r["policyname"])} on public.{ident(r["tablename"])} as {r["permissive"].lower()} for {r["cmd"].lower()}'
    s += ' to ' + ', '.join(x if x == 'public' else ident(x) for x in r['roles'])
    if r['qual']:
        s += f' using ({r["qual"]})'
    if r['with_check']:
        s += f' with check ({r["with_check"]})'
    out.append(('policy', s))

# Function privileges (the booking surface relies on revoke-from-public + explicit grants)
for r in q("""select p.oid::regprocedure::text sig,
                     coalesce((select json_agg(json_build_object('g', case when a.grantee = 0 then 'public' else a.grantee::regrole::text end))
                               from aclexplode(p.proacl) a where a.privilege_type = 'EXECUTE'), '[]'::json) grants
              from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proacl is not null"""):
    sig = r['sig']
    out.append(('grant', f'revoke all on function {sig} from public, anon, authenticated, service_role'))
    for g in r['grants']:
        who = g['g']
        if who in ('public', 'anon', 'authenticated', 'service_role', 'postgres'):
            out.append(('grant', f'grant execute on function {sig} to {who}'))

# Realtime publication membership
for r in q("""select schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'"""):
    out.append(('pub', f'alter publication supabase_realtime add table public.{ident(r["tablename"])}'))

with open(os.path.join(HERE, 'prod_schema.json'), 'w') as f:
    json.dump([{'phase': p, 'sql': s} for p, s in out], f)
with open(os.path.join(HERE, 'prod_schema.sql'), 'w') as f:
    f.write('-- Exported read-only from production by export_schema.py. Schema only, no data.\n\n')
    for p, s in out:
        f.write(f'-- [{p}]\n{s};\n\n')

from collections import Counter
print(dict(Counter(p for p, _ in out)))
