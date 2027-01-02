-- Just enough of what Supabase provides for supabase/schema.sql to run in a plain Postgres.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login noinherit password 'test';
grant anon, authenticated, service_role to authenticator;   -- as Supabase does
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
create function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
-- Supabase hands every new table and function to both roles. Do the same,
-- so the tests prove that schema.sql takes those rights away again.
alter default privileges in schema public grant all on tables to anon, authenticated;
-- The server's own role gets no reading or writing rights by itself, as on the real project.
alter default privileges in schema public grant references, trigger, truncate on tables to service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated;
