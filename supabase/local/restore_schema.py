#!/usr/bin/env python3
"""Apply prod_schema.json (and optional extra .sql files) to the LOCAL Docker database.

    python3 -I supabase/local/restore_schema.py [extra.sql ...]

Each statement runs on its own inside a DO block that records failures, and
failed statements are retried in later passes, so dependency order (a view on
a view, a default calling a function) sorts itself out. Talks only to the
local container `supabase_db_lume`; it never touches production.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
CONTAINER = 'supabase_db_lume'


def psql(sql):
    r = subprocess.run(['docker', 'exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres',
                        '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1'],
                       input=sql, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(r.stderr)
    return r.stdout


def wrap(i, sql):
    outer, inner = f'$o{i}x$', f'$s{i}x$'
    assert outer not in sql and inner not in sql
    return (f"do {outer} begin execute {inner}{sql}{inner}; "
            f"exception when others then insert into _restore_fail values ({i}, sqlerrm); end {outer};\n")


stmts = [s['sql'] for s in json.load(open(os.path.join(HERE, 'prod_schema.json')))]

psql('set client_min_messages = warning; drop schema if exists public cascade; create schema public; '
     'grant usage on schema public to postgres, anon, authenticated, service_role; '
     'grant all on all tables in schema public to postgres, anon, authenticated, service_role; '
     'alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role; '
     'alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role; '
     'alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role; '
     'drop trigger if exists on_auth_user_created on auth.users;')

pending = list(range(len(stmts)))
for pass_no in range(1, 8):
    body = 'set check_function_bodies = off; set client_min_messages = error;\n'
    body += 'create temp table _restore_fail (i int, err text);\n'
    body += ''.join(wrap(i, stmts[i]) for i in pending)
    body += "select coalesce(json_agg(json_build_object('i', i, 'e', err)), '[]') from _restore_fail;\n"
    fails = json.loads(psql(body).strip().splitlines()[-1])
    print(f'pass {pass_no}: {len(pending) - len(fails)} ok, {len(fails)} failed')
    if not fails or len(fails) == len(pending):
        break
    pending = [f['i'] for f in fails]

for f in fails:
    print(f'  ! {f["e"]}\n    {stmts[f["i"]][:160]!r}')

for extra in sys.argv[1:]:
    print(f'applying {extra}')
    print(psql(open(extra).read()) or '  ok')

psql("notify pgrst, 'reload schema';")
