-- Momentum's database. Paste this whole file into the Supabase SQL Editor and press Run.
-- It is safe to run again.

create table if not exists public.tasks (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) <= 500),
  notes text check (char_length(notes) <= 5000),
  deadline timestamptz,
  priority integer,
  status text not null check (status in ('open', 'done', 'parked')),
  first_step text check (char_length(first_step) <= 500),
  size_estimate integer,
  frozen_step text check (char_length(frozen_step) <= 500),
  cue text check (char_length(cue) <= 500),
  if_then_plan text check (char_length(if_then_plan) <= 1000),
  frozen_count integer,
  queue_at double precision not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  device_id text,
  field_times jsonb not null default '{}',
  synced_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid,
  step text check (char_length(step) <= 500),
  started_at timestamptz not null,
  ended_at timestamptz,
  planned_minutes integer not null,
  actual_minutes double precision,
  outcome text check (outcome in ('finished', 'progressed', 'stuck', 'interrupted')),
  stuck_reason text,
  parked_count integer,
  cue_used text,
  sound_on boolean,
  vibration_on boolean,
  streak_setting boolean,
  theme text,
  time_of_day text,
  device_type text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  device_id text,
  field_times jsonb not null default '{}',
  synced_at timestamptz not null default now()
);

create table if not exists public.parked_thoughts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid,
  text text not null check (char_length(text) <= 2000),
  resolved_as text not null check (resolved_as in ('task', 'dropped', 'pending')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  device_id text,
  field_times jsonb not null default '{}',
  synced_at timestamptz not null default now()
);

-- Added after the first version. Running this file again brings an older table up to date.
alter table public.tasks add column if not exists substeps jsonb;   -- [{"text": "…", "done": false}]
alter table public.tasks add column if not exists want text;        -- something enjoyed only during this task

create index if not exists tasks_sync on public.tasks (user_id, synced_at);
create index if not exists sessions_sync on public.sessions (user_id, synced_at);
create index if not exists parked_thoughts_sync on public.parked_thoughts (user_id, synced_at);

-- Size limits, so one account can't fill the free database. (Written as separate steps
-- so that running this file again also updates tables made by an earlier version.)
do $$
declare item record;
begin
  for item in select * from (values
    ('tasks', 'tasks_small', 'coalesce(char_length(device_id), 0) <= 80 and octet_length(field_times::text) <= 4000
      and coalesce(octet_length(substeps::text), 0) <= 16000 and coalesce(char_length(want), 0) <= 200'),
    ('sessions', 'sessions_small', 'coalesce(char_length(device_id), 0) <= 80 and octet_length(field_times::text) <= 4000
      and coalesce(char_length(stuck_reason), 0) <= 40 and coalesce(char_length(cue_used), 0) <= 500
      and coalesce(char_length(theme), 0) <= 20 and coalesce(char_length(time_of_day), 0) <= 20
      and coalesce(char_length(device_type), 0) <= 40'),
    ('parked_thoughts', 'parked_thoughts_small', 'coalesce(char_length(device_id), 0) <= 80 and octet_length(field_times::text) <= 4000')
  ) as limits(table_name, constraint_name, rule) loop
    execute format('alter table public.%I drop constraint if exists %I', item.table_name, item.constraint_name);
    execute format('alter table public.%I add constraint %I check (%s)', item.table_name, item.constraint_name, item.rule);
  end loop;
end $$;

create or replace function public.row_cap() returns trigger
language plpgsql set search_path = '' as $$
declare
  is_new boolean;
  total integer;
begin
  execute format('select not exists (select 1 from public.%I where id = $1)', tg_table_name) into is_new using new.id;
  if is_new then
    execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into total using new.user_id;
    if total >= tg_argv[0]::integer then
      raise exception 'row limit reached' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

-- Last write wins, field by field. field_times says when each field was last changed
-- on a phone. An older change never overwrites a newer one, whatever order they arrive in.
create or replace function public.merge_fields() returns trigger
language plpgsql set search_path = '' as $$
declare
  old_row jsonb;
  new_row jsonb;
  times jsonb;
  field record;
begin
  if tg_op = 'INSERT' then
    new.synced_at := clock_timestamp();
    return new;
  end if;

  old_row := to_jsonb(old);
  new_row := to_jsonb(new);
  times := old.field_times;

  for field in select key, value from jsonb_each_text(old.field_times) loop
    if (new.field_times ->> field.key) is null
       or (new.field_times ->> field.key)::timestamptz < field.value::timestamptz then
      new_row := jsonb_set(new_row, array[field.key], coalesce(old_row -> field.key, 'null'::jsonb));
    end if;
  end loop;

  for field in select key, value from jsonb_each_text(new.field_times) loop
    if (times ->> field.key) is null
       or field.value::timestamptz > (times ->> field.key)::timestamptz then
      times := times || jsonb_build_object(field.key, field.value);
    end if;
  end loop;

  new := jsonb_populate_record(new, new_row);
  new.field_times := times;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.device_id := old.device_id;
  new.updated_at := greatest(old.updated_at, new.updated_at);
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- Row-level security: each person can see and change only their own rows.
do $$
declare name text;
begin
  foreach name in array array['tasks', 'sessions', 'parked_thoughts'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('drop policy if exists own_rows on public.%I', name);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', name);
    execute format('revoke all on public.%I from anon, authenticated', name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', name);
    execute format('drop trigger if exists merge_fields on public.%I', name);
    execute format('create trigger merge_fields before insert or update on public.%I
                    for each row execute function public.merge_fields()', name);
  end loop;
end $$;

drop trigger if exists row_cap on public.tasks;
create trigger row_cap before insert on public.tasks for each row execute function public.row_cap('5000');
drop trigger if exists row_cap on public.sessions;
create trigger row_cap before insert on public.sessions for each row execute function public.row_cap('20000');
drop trigger if exists row_cap on public.parked_thoughts;
create trigger row_cap before insert on public.parked_thoughts for each row execute function public.row_cap('5000');

-- Everything that changed since a phone last looked. Runs as the caller, so the rules above apply.
create or replace function public.changes_since(since timestamptz) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'now', now(),
    'tasks', coalesce((select jsonb_agg(t) from public.tasks t where t.synced_at > since), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(s) from public.sessions s where s.synced_at > since), '[]'::jsonb),
    'parked_thoughts', coalesce((select jsonb_agg(p) from public.parked_thoughts p where p.synced_at > since), '[]'::jsonb)
  )
$$;

-- "Delete my data": removes the signed-in person's account, and their rows with it.
-- It takes no argument, so nobody can use it on anyone else.
create or replace function public.delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid())
$$;

revoke execute on function public.changes_since(timestamptz), public.delete_account() from public, anon;
grant execute on function public.changes_since(timestamptz), public.delete_account() to authenticated;

-- A log of AI suggestions: how long they took and whether they worked. Never the task text.
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind = 'shrink'),
  provider text not null check (char_length(provider) <= 40),
  model text not null check (char_length(model) <= 80),
  latency_ms integer not null,
  status text not null check (char_length(status) <= 40),
  created_at timestamptz not null default now()
);
create index if not exists ai_requests_recent on public.ai_requests (user_id, created_at);

alter table public.ai_requests enable row level security;
drop policy if exists own_rows on public.ai_requests;
create policy own_rows on public.ai_requests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ai_requests from anon, authenticated;
-- People can read their own rows. Only the two functions below write them, so the
-- daily limit can't be dodged or filled with made-up rows.
grant select on public.ai_requests to authenticated;

-- Takes one of today's places before the AI is asked, so calls made at the same
-- moment can't all slip under the limit. 50 a day per person, 500 for everyone together.
create or replace function public.ai_reserve(provider text, model text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  request_id uuid;
begin
  if me is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('momentum.ai'));
  if (select count(*) from public.ai_requests r where r.user_id = me and r.created_at > now() - interval '24 hours') >= 50
     or (select count(*) from public.ai_requests r where r.created_at > now() - interval '24 hours') >= 500 then
    return null;
  end if;
  insert into public.ai_requests (user_id, kind, provider, model, latency_ms, status)
  values (me, 'shrink', provider, model, 0, 'asked') returning id into request_id;
  return request_id;
end $$;

create or replace function public.ai_log(request_id uuid, latency_ms integer, status text) returns void
language sql security definer set search_path = '' as $$
  update public.ai_requests r set latency_ms = ai_log.latency_ms, status = ai_log.status
  where r.id = ai_log.request_id and r.user_id = (select auth.uid()) and r.status = 'asked'
$$;

revoke execute on function public.ai_reserve(text, text), public.ai_log(uuid, integer, text) from public, anon;
grant execute on function public.ai_reserve(text, text), public.ai_log(uuid, integer, text) to authenticated;
