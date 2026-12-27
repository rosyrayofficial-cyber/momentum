-- Just enough of what Supabase provides for supabase/schema.sql to run in a plain Postgres.
create role anon nologin;
create role authenticated nologin;
create role authenticator login noinherit password 'test';
grant anon, authenticated to authenticator;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
create function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
-- Supabase hands every new table and function to both roles. Do the same,
-- so the tests prove that schema.sql takes those rights away again.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
