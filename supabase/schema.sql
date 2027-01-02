-- Atlas's database. Paste this whole file into the Supabase SQL Editor and press Run.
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
alter table public.tasks add column if not exists remind_at timestamptz;   -- when to remind, if asked
create index if not exists tasks_remind on public.tasks (remind_at) where status = 'open' and remind_at is not null;
alter table public.tasks add column if not exists repeat_rule text;          -- daily, weekdays, weekly, monthly, yearly
alter table public.sessions add column if not exists seen_end boolean;       -- the end of the timer was seen in the app
alter table public.tasks drop column if exists draft;                       -- never used: drafts stay on the phone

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
      and coalesce(octet_length(substeps::text), 0) <= 16000 and coalesce(char_length(want), 0) <= 200
      and (repeat_rule is null or repeat_rule in (''daily'', ''weekdays'', ''weekly'', ''monthly'', ''yearly''))'),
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
-- The log outlives a deleted account for a day, so deleting and signing up again doesn't reset the
-- daily limit. All that stays is a scrambled form of the email address, erased after two days.
alter table public.ai_requests add column if not exists email_hash text;
alter table public.ai_requests alter column user_id drop not null;
alter table public.ai_requests drop constraint if exists ai_requests_user_id_fkey;
alter table public.ai_requests add constraint ai_requests_user_id_fkey foreign key (user_id) references auth.users (id) on delete set null;
create index if not exists ai_requests_email on public.ai_requests (email_hash, created_at) where email_hash is not null;

alter table public.ai_requests enable row level security;
drop policy if exists own_rows on public.ai_requests;
create policy own_rows on public.ai_requests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ai_requests from anon, authenticated;
-- People can read their own rows. Only the two functions below write them, so the
-- daily limit can't be dodged or filled with made-up rows.
grant select on public.ai_requests to authenticated;

-- Takes one of today's places before the AI is asked, so calls made at the same moment can't all
-- slip under the limit. 150 a day per person; the overall ceiling only stops a runaway, the real
-- money limit is the prepaid credit at the AI company.
create or replace function public.ai_reserve(provider text, model text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  who text;
  request_id uuid;
begin
  if me is null then return null; end if;
  select md5(lower(u.email)) into who from auth.users u where u.id = me;
  perform pg_advisory_xact_lock(hashtext('momentum.ai'));
  update public.ai_requests r set email_hash = null where r.email_hash is not null and r.created_at < now() - interval '2 days';
  if (select count(*) from public.ai_requests r where (r.user_id = me or r.email_hash = who) and r.created_at > now() - interval '24 hours') >= 150
     or (select count(*) from public.ai_requests r where r.created_at > now() - interval '24 hours') >= 20000 then
    return null;
  end if;
  insert into public.ai_requests (user_id, email_hash, kind, provider, model, latency_ms, status)
  values (me, who, 'shrink', provider, model, 0, 'asked') returning id into request_id;
  return request_id;
end $$;

create or replace function public.ai_log(request_id uuid, latency_ms integer, status text) returns void
language sql security definer set search_path = '' as $$
  update public.ai_requests r set latency_ms = ai_log.latency_ms, status = ai_log.status
  where r.id = ai_log.request_id and r.user_id = (select auth.uid()) and r.status = 'asked'
$$;

revoke execute on function public.ai_reserve(text, text), public.ai_log(uuid, integer, text) from public, anon;
grant execute on function public.ai_reserve(text, text), public.ai_log(uuid, integer, text) to authenticated;

-- ---------- Reminders ----------

-- The phones that asked for notifications. Only real push services are accepted as addresses, so
-- the server can't be made to call anything else.
create table if not exists public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 100),
  auth text not null check (char_length(auth) <= 40),
  show_names boolean not null default true,       -- the owner chose: names show
  tz text not null default 'UTC' check (char_length(tz) <= 64),
  morning time,                 -- null: no morning message
  nudge boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.push_subscriptions add column if not exists timer boolean not null default true;    -- when the timer ends
alter table public.push_subscriptions add column if not exists monday boolean not null default true;   -- after quiet days
alter table public.push_subscriptions enable row level security;
drop policy if exists own_rows on public.push_subscriptions;
create policy own_rows on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;     -- the sender reads them

-- One phone, one owner: saving takes the address over from whoever used this phone before.
-- At most five phones a person.
drop function if exists public.save_push(text, text, text, boolean, text, time, boolean);   -- before the two new ones
create or replace function public.save_push(p_endpoint text, p_key text, p_auth text, p_show boolean,
  p_tz text, p_morning time, p_nudge boolean, p_timer boolean default null, p_monday boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  had_timer boolean;
  had_monday boolean;
begin
  if (select auth.uid()) is null then raise exception 'signed out'; end if;
  perform now() at time zone p_tz;        -- a bad zone fails here, not in everyone's minute job
  select s.timer, s.monday into had_timer, had_monday from public.push_subscriptions s
  where s.endpoint = p_endpoint and s.user_id = (select auth.uid());
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, show_names, tz, morning, nudge, timer, monday)
  values (p_endpoint, (select auth.uid()), p_key, p_auth, p_show, p_tz, p_morning, p_nudge,
    coalesce(p_timer, had_timer, true), coalesce(p_monday, had_monday, true));      -- an older app sends neither
  delete from public.push_subscriptions s where s.user_id = (select auth.uid()) and s.endpoint not in (
    select x.endpoint from public.push_subscriptions x where x.user_id = (select auth.uid()) order by x.updated_at desc limit 5);
end $$;
revoke execute on function public.save_push(text, text, text, boolean, text, time, boolean, boolean, boolean) from public, anon;
grant execute on function public.save_push(text, text, text, boolean, text, time, boolean, boolean, boolean) to authenticated;

-- What has been sent. The primary key is what stops a second copy.
create table if not exists public.notices (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('at', 'morning', 'nudge')),
  ref text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.notices drop constraint if exists notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('at', 'morning', 'nudge', 'timer', 'monday'));
alter table public.notices enable row level security;       -- no policy: only the server
revoke all on public.notices from anon, authenticated;
grant select, delete on public.notices to service_role;                -- to let a failed send try again

-- What is due this minute, claimed so that it is sent once. A reminder at its time (dropped when
-- more than an hour late), one note each morning with what is on today, and, at six in the evening,
-- one about a task still open when nothing has been started, ticked or finished that day. A task that
-- repeats is reminded each time it comes round, whether or not the last one was ticked. A timer that
-- ran out while the app was closed gets one message, and a Monday after three days with nothing
-- added, started or finished gets one to begin again, in place of that morning's note. What Atlas
-- sends unasked (morning, six o'clock, Monday) stops after three days with no answer.
drop function if exists public.claim_notices();      -- what it returns has changed since the first one
create or replace function public.claim_notices() returns table (user_id uuid, kind text, ref text, task_id uuid, title text, step text, today jsonb)
language sql security definer set search_path = '' as $$
  with phone as (       -- the phone used last says which time zone and settings count
    select distinct on (s.user_id) s.user_id, s.morning, s.nudge, s.timer, s.monday, s.tz, now() at time zone s.tz as local
    from public.push_subscriptions s order by s.user_id, s.updated_at desc
  ), open as (          -- the next step is the one the app shows: never one already ticked off
    select t.*, coalesce(t.frozen_step,
      (select x.value ->> 'text'
        from jsonb_array_elements(case jsonb_typeof(t.substeps) when 'array' then t.substeps else '[]'::jsonb end)
          with ordinality as x(value, n)
        where x.value -> 'done' is distinct from 'true'::jsonb order by x.n limit 1),
      t.first_step) as next_step
    from public.tasks t where t.status = 'open'
  ), quiet as (         -- Monday, and nothing added, started or finished for three days
    select p.user_id from phone p
    where p.monday and extract(isodow from p.local) = 1
      and not exists (select 1 from public.sessions x where x.user_id = p.user_id and x.started_at > now() - interval '3 days')
      and not exists (select 1 from public.tasks t where t.user_id = p.user_id
        and (t.created_at > now() - interval '3 days' or (t.status <> 'open' and t.updated_at > now() - interval '3 days')))
  ), moved as (         -- the last time they started, ticked or finished anything, and when their day began
    select p.user_id,
      (date_trunc('day', p.local - interval '3 hours') + interval '3 hours') at time zone p.tz as day_began,
      greatest(
        (select max(x.started_at) from public.sessions x where x.user_id = p.user_id),
        (select max(t.updated_at) from public.tasks t where t.user_id = p.user_id
          and (t.status <> 'open' or jsonb_path_exists(t.substeps, '$[*] ? (@.done == true)')))) as done_at,
      (select max(t.created_at) from public.tasks t where t.user_id = p.user_id) as added_at
    from phone p
  ), unanswered as (    -- the days before today when Atlas wrote first and nothing was added, started or finished since
    select p.user_id,
      count(distinct (n.sent_at at time zone p.tz - interval '3 hours')::date)
        filter (where (n.sent_at at time zone p.tz - interval '3 hours')::date < (p.local - interval '3 hours')::date) as days,
      coalesce(bool_or(n.kind = 'monday'), false) as monday
    from phone p
    join moved m on m.user_id = p.user_id
    left join public.notices n on n.user_id = p.user_id and n.kind in ('morning', 'nudge', 'monday')
      and n.sent_at > coalesce(greatest(m.done_at, m.added_at), '-infinity')
    group by p.user_id, p.tz, p.local
  ), turns as (         -- each time a reminder comes: once, or today's and yesterday's turn of a repeat
    select t.user_id, t.id, t.title, t.next_step, t.remind_at as at
    from open t where t.repeat_rule is null and t.remind_at is not null
    union all
    select t.user_id, t.id, t.title, t.next_step, (d.day + (t.remind_at at time zone p.tz)::time) at time zone p.tz
    from open t
    join phone p on p.user_id = t.user_id
    cross join lateral (values (p.local::date), (p.local::date - 1)) as d(day)
    cross join lateral (select (t.remind_at at time zone p.tz)::date as day) as first
    cross join lateral (select
      extract(day from first.day) as day,
      extract(day from date_trunc('month', first.day) + interval '1 month - 1 day') as last,
      extract(day from date_trunc('month', d.day) + interval '1 month - 1 day') as this_last) as m
    where t.remind_at is not null and d.day >= first.day and case t.repeat_rule
      when 'daily' then true
      when 'weekdays' then extract(isodow from d.day) < 6
      when 'weekly' then extract(isodow from d.day) = extract(isodow from first.day)
      when 'monthly' then extract(day from d.day) =
        case when m.day >= 28 and m.day = m.last then m.this_last else least(m.day, m.this_last) end
      when 'yearly' then extract(month from d.day) = extract(month from first.day) and extract(day from d.day) = least(m.day, m.this_last)
      else false end
  ), clock as (         -- what has a time today, on the person's own clock
    select t.id, min(t.at at time zone p.tz) as at
    from turns t join phone p on p.user_id = t.user_id
    where (t.at at time zone p.tz)::date = p.local::date
    group by t.id
  ), due as (
    select t.user_id, 'at' as kind, t.id::text || '|' || extract(epoch from t.at)::bigint as ref,
      t.id as task_id, t.title, t.next_step as step, null::jsonb as today
    from turns t join phone p on p.user_id = t.user_id
    where t.at <= now() and t.at > now() - interval '1 hour'
    union all
    -- The morning note: what is on today, the first task first. The first is the work to start with,
    -- in Home's order; what has a time today gets a message of its own then, so it comes first only
    -- when there is nothing else. After it: today's times, then the rest of today's work. Left out:
    -- what is for a later day, and, after the first, what is due in a week or more.
    -- The Monday one comes at the morning time, or at nine when there is none. Never both.
    select p.user_id, case when q.user_id is null then 'morning' else 'monday' end,
      -- The third day with no answer says it is the last, when nothing at six will say it.
      p.local::date::text || case when q.user_id is null and u.days = 2 and not p.nudge then '|last' else '' end,
      d.id, d.title, d.next_step, d.today
    from phone p
    join unanswered u on u.user_id = p.user_id
    left join quiet q on q.user_id = p.user_id
    cross join lateral (
      select (array_agg(z.id order by z.n))[1] as id, (array_agg(z.title order by z.n))[1] as title,
        (array_agg(z.next_step order by z.n))[1] as next_step,
        jsonb_agg(jsonb_build_object('title', z.title, 'at', to_char(z.at, 'HH24:MI'), 'must', z.must) order by z.n) as today
      from (
        select y.*, row_number() over (order by y.id = y.first desc, y.at, y.home) as n
        from (
          select x.*, first_value(x.id) over (order by not x.work, case when not x.work then x.at end, x.home) as first
          from (
            select t.id, t.title, t.next_step, c.at,
              coalesce((t.remind_at is null or (t.repeat_rule is null and ((t.remind_at at time zone p.tz)::date < p.local::date
                  or (t.deadline at time zone p.tz)::date <= p.local::date + 2)))
                and (t.repeat_rule is null or t.deadline is null or (t.deadline at time zone p.tz)::date <= p.local::date), false) as work,
              c.at is not null or coalesce(t.priority > 0, false)
                or coalesce((t.deadline at time zone p.tz)::date <= p.local::date, false) as must,
              coalesce(t.priority > 0, false) or coalesce(jsonb_path_exists(t.substeps, '$[*] ? (@.done == true)'), false)
                or coalesce((t.deadline at time zone p.tz)::date <= p.local::date + 6, true) as soon,
              row_number() over (order by t.priority desc nulls last,
                case when (t.deadline at time zone p.tz)::date <= p.local::date + 1 then t.deadline end nulls last,
                jsonb_path_exists(t.substeps, '$[*] ? (@.done == true)') desc nulls last,
                case when (t.deadline at time zone p.tz)::date <= p.local::date + 14 then t.deadline end nulls last,
                t.created_at) as home
            from open t left join clock c on c.id = t.id
            where t.user_id = p.user_id
          ) x where x.work or x.at is not null
        ) y where y.id = y.first or y.at is not null or y.soon
      ) z where z.n <= 30
      having count(*) > 0
    ) d
    where p.local - (p.local::date + coalesce(p.morning, case when q.user_id is not null then time '09:00' end))
        between interval '0' and interval '1 hour'
      -- Quiet after three days with no answer. One Monday message may still ask them back.
      and (u.days < 3 or (q.user_id is not null and not u.monday))
      and not exists (select 1 from public.notices n where n.user_id = p.user_id and n.kind in ('morning', 'monday')
        and n.ref in (p.local::date::text, p.local::date::text || '|last'))
    union all
    -- The timer ran out and the app didn't see it: 15 seconds of grace for the app to say it did.
    -- More time added makes a new end, so a new message.
    select x.user_id, 'timer', x.id::text || '|' || x.planned_minutes, t.id, t.title, x.step, null::jsonb
    from phone p
    join public.sessions x on x.user_id = p.user_id and x.ended_at is null and not coalesce(x.seen_end, false)
    join open t on t.id = x.task_id and t.user_id = p.user_id
    where p.timer and x.started_at + make_interval(mins => x.planned_minutes)
      between now() - interval '10 minutes' and now() - interval '15 seconds'
    union all
    -- Six in the evening and nothing done yet: one message, naming what Home would show first. On the
    -- third day with no answer it says it is the last, and Atlas stays quiet until they are back.
    -- A task added in the last three hours is left alone.
    select p.user_id, 'nudge', p.local::date::text || case when u.days = 2 then '|last' else '' end,
      f.id, f.title, f.next_step, null::jsonb
    from phone p
    join moved m on m.user_id = p.user_id
    join unanswered u on u.user_id = p.user_id
    cross join lateral (
      select * from open t where t.user_id = p.user_id and t.created_at < now() - interval '3 hours'
        and (t.remind_at is null or (t.repeat_rule is null and t.remind_at < now()))
        and (t.repeat_rule is null or t.deadline is null or (t.deadline at time zone p.tz)::date <= p.local::date)
      order by t.priority desc nulls last,
        case when (t.deadline at time zone p.tz)::date <= p.local::date + 1 then t.deadline end nulls last,
        jsonb_path_exists(t.substeps, '$[*] ? (@.done == true)') desc nulls last,
        case when (t.deadline at time zone p.tz)::date <= p.local::date + 14 then t.deadline end nulls last,
        t.created_at limit 1) f
    where p.nudge and extract(hour from p.local) = 18
      and u.days < 3
      and coalesce(m.done_at, '-infinity') < m.day_began
      and not exists (select 1 from public.notices n where n.user_id = p.user_id and n.kind = 'nudge' and n.sent_at > now() - interval '20 hours')
      and not exists (select 1 from public.notices n where n.user_id = p.user_id and n.kind = 'monday' and n.ref = p.local::date::text)
  ), claimed as (
    insert into public.notices (user_id, kind, ref)
    select d.user_id, d.kind, d.ref from due d
    where not exists (select 1 from public.notices n where (n.user_id, n.kind, n.ref) = (d.user_id, d.kind, d.ref))
    limit 200
    on conflict do nothing returning notices.user_id, notices.kind, notices.ref
  )
  select d.user_id, d.kind, d.ref, d.task_id, d.title, d.step, d.today
  from due d join claimed c on (c.user_id, c.kind, c.ref) = (d.user_id, d.kind, d.ref)
$$;
revoke execute on function public.claim_notices() from public, anon, authenticated;
grant execute on function public.claim_notices() to service_role;

-- One free try of the microphone on the first visit, before there is an account. Only the "shrink"
-- function (service role) touches this. It holds a scrambled connection address and a time, never
-- words, and is emptied after two days. At most 3 tries a day per connection and 200 a day in all.
create table if not exists public.trial_mic (
  id bigint generated always as identity primary key,
  who text not null check (char_length(who) <= 64),
  created_at timestamptz not null default now()
);
create index if not exists trial_mic_recent on public.trial_mic (created_at);
alter table public.trial_mic enable row level security;
revoke all on public.trial_mic from anon, authenticated;
grant select, insert, delete on public.trial_mic to service_role;

create or replace function public.trial_reserve(who_hash text) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('trial_mic'));
  delete from public.trial_mic where created_at < now() - interval '2 days';
  if (select count(*) from public.trial_mic where created_at > now() - interval '1 day') >= 200 then return false; end if;
  if (select count(*) from public.trial_mic where who = who_hash and created_at > now() - interval '1 day') >= 3 then return false; end if;
  insert into public.trial_mic (who) values (who_hash);
  return true;
end $$;
revoke all on function public.trial_reserve(text) from public, anon, authenticated;
grant execute on function public.trial_reserve(text) to service_role;
