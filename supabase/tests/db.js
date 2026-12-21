/**
 * An in-process Postgres (PGlite) with just enough of Supabase stubbed in —
 * auth.uid(), the authenticated role, storage tables, the realtime
 * publication — to apply supabase/schema.sql and exercise its RLS policies
 * without a Supabase project or Docker.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const SCHEMA = readFileSync(here('../schema.sql'), 'utf8');
export const SCHEMA_BEFORE_V1 = readFileSync(here('./fixtures/schema.before-v1.sql'), 'utf8');
// The schema that was live before companies could sign themselves up (frozen copy).
export const SCHEMA_V1_SINGLE_COMPANY = readFileSync(here('./fixtures/schema.v1-single-company.sql'), 'utf8');

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key, email text,
  raw_user_meta_data jsonb not null default '{}', raw_app_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text);
alter table storage.objects enable row level security;  -- as on Supabase
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create publication supabase_realtime;
`;

const GRANTS = `
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant all on all tables in schema public to authenticated, service_role;
grant all on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
grant all on all tables in schema storage to authenticated;
`;

export async function createDb({ schema = SCHEMA } = {}) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  if (schema) await applySchema(db, schema);
  return db;
}

export async function applySchema(db, schema = SCHEMA) {
  await db.exec(schema);
  await db.exec(GRANTS);
}

let n = 0;
export const DEFAULT_ORG = '00000000-0000-0000-0000-000000000001';

/**
 * Creates a login the way the admin-users Edge Function does — company in the
 * service-only app metadata, so the signup trigger makes its profile there —
 * and gives it a role. `selfSignup` creates a login with no company, like
 * someone registering from the login screen (no profile until create_org).
 */
export async function createUser(db, { role, name, orgId, username, selfSignup = false } = {}) {
  n += 1;
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const org = orgId ?? DEFAULT_ORG;
  // A company made directly in a test needs its shipped roles first.
  const hasRoles = await db.query('select 1 from information_schema.columns where table_name = $1 and column_name = $2', ['roles', 'org_id']);
  if (orgId && hasRoles.rows.length) await db.query('select public.seed_org_roles($1)', [orgId]);
  await db.query('insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3, $4)', [
    id, `u${n}@test.local`, { name: name ?? `User ${n}` },
    selfSignup ? {} : { org_id: org, ...(username ? { username } : {}) },
  ]);
  if (role) await db.query('update public.profiles set role_id = $1 where id = $2', [role, id]);
  return id;
}

/** Runs one statement as a signed-in user, with RLS in force. */
export async function as(db, userId, sql, params = []) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId}', false); set role authenticated;`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

export const one = async (p) => (await p).rows[0];
export const rows = async (p) => (await p).rows;
