-- =============================================================================
-- Secret Santa — mutual gift-exchange pairing
--
-- Security model
--   * anon (public website)   : no table access at all. May call get_public_event().
--   * authenticated            : table access only through RLS policies that require
--                                public.is_admin(); admins are listed in admin_users.
--   * service_role             : used only inside the reveal-match Edge Function to call
--                                reveal_match(), which returns one recipient profile.
--   * assignments are readable by NOBODY through the API (not even admins).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.event_status as enum ('draft', 'ready', 'draw_in_progress', 'completed', 'locked');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.normalize_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(coalesce(p_email, '')));
$$;

create or replace function public.is_valid_email(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(p_email) between 3 and 254
     and p_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';
$$;

create or replace function public.interests_valid(p_interests text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(p_interests) between 1 and 20
     and not exists (
       select 1 from unnest(p_interests) as i(v)
       where v is null or char_length(btrim(v)) = 0 or char_length(v) > 80
     );
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.admin_users is
  'Allowlist of Supabase Auth users who may administer Secret Santa. Insert rows only via the SQL editor.';

create table public.events (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  event_date  date,
  budget_min  numeric(12, 2) check (budget_min >= 0),
  budget_max  numeric(12, 2) check (budget_max >= 0),
  currency    text not null default 'VND' check (char_length(btrim(currency)) between 1 and 8),
  status      public.event_status not null default 'draft',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint events_budget_range check (budget_min is null or budget_max is null or budget_min <= budget_max)
);
-- MVP: exactly one active event is exposed publicly.
create unique index events_single_active on public.events (is_active) where is_active;

create table public.participants (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references public.events (id) on delete cascade,
  full_name         text not null check (char_length(btrim(full_name)) between 1 and 120),
  nickname          text not null check (char_length(btrim(nickname)) between 1 and 60),
  email             text not null check (public.is_valid_email(public.normalize_email(email))),
  normalized_email  text generated always as (lower(btrim(email))) stored,
  interests         text[] not null check (public.interests_valid(interests)),
  wishlist          text not null default '' check (char_length(wishlist) <= 1000),
  note              text not null default '' check (char_length(note) <= 1000),
  first_revealed_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint participants_email_unique_per_event unique (event_id, normalized_email),
  constraint participants_id_event_unique unique (id, event_id)
);
create index participants_event_idx on public.participants (event_id);

create table public.fixed_pairs (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events (id) on delete cascade,
  participant_a_id uuid not null,
  participant_b_id uuid not null,
  mutual           boolean not null default true check (mutual),
  created_at       timestamptz not null default now(),
  constraint fixed_pairs_no_self check (participant_a_id <> participant_b_id),
  -- composite FKs guarantee both participants belong to the same event
  constraint fixed_pairs_a_fk foreign key (participant_a_id, event_id)
    references public.participants (id, event_id) on delete cascade,
  constraint fixed_pairs_b_fk foreign key (participant_b_id, event_id)
    references public.participants (id, event_id) on delete cascade
);
create index fixed_pairs_event_idx on public.fixed_pairs (event_id);
create index fixed_pairs_a_idx on public.fixed_pairs (participant_a_id);
create index fixed_pairs_b_idx on public.fixed_pairs (participant_b_id);

create table public.draws (
  id                uuid primary key default gen_random_uuid(),
  -- one draw per event, enforced by the database
  event_id          uuid not null unique references public.events (id) on delete cascade,
  status            text not null check (status in ('in_progress', 'completed', 'locked')),
  participant_count integer not null check (participant_count >= 2 and participant_count % 2 = 0),
  fixed_pair_count  integer not null check (fixed_pair_count >= 0),
  random_pair_count integer not null check (random_pair_count >= 0),
  created_by        uuid,
  created_at        timestamptz not null default now(),
  completed_at      timestamptz,
  locked_at         timestamptz,
  constraint draws_pair_total check (fixed_pair_count + random_pair_count = participant_count / 2)
);

create table public.assignments (
  id                       uuid primary key default gen_random_uuid(),
  event_id                 uuid not null references public.events (id) on delete cascade,
  draw_id                  uuid not null references public.draws (id) on delete cascade,
  santa_participant_id     uuid not null,
  recipient_participant_id uuid not null,
  source                   text not null check (source in ('fixed', 'random')),
  created_at               timestamptz not null default now(),
  constraint assignments_no_self check (santa_participant_id <> recipient_participant_id),
  constraint assignments_unique_santa unique (event_id, santa_participant_id),
  constraint assignments_unique_recipient unique (event_id, recipient_participant_id),
  constraint assignments_santa_fk foreign key (santa_participant_id, event_id)
    references public.participants (id, event_id),
  constraint assignments_recipient_fk foreign key (recipient_participant_id, event_id)
    references public.participants (id, event_id)
);
create index assignments_draw_idx on public.assignments (draw_id);

-- Database-backed rate limiting for the public reveal endpoint.
create table public.reveal_attempts (
  id         bigint generated always as identity primary key,
  client_key text not null check (char_length(client_key) between 1 and 128),
  email_key  text not null check (char_length(email_key) = 64),
  success    boolean not null,
  created_at timestamptz not null default now()
);
create index reveal_attempts_client_idx on public.reveal_attempts (client_key, created_at desc);
create index reveal_attempts_email_idx on public.reveal_attempts (email_key, created_at desc);
create index reveal_attempts_created_idx on public.reveal_attempts (created_at);

create table public.rate_limit_config (
  id                        boolean primary key default true check (id),
  per_client_max            integer not null default 10 check (per_client_max > 0),
  per_client_window_seconds integer not null default 600 check (per_client_window_seconds > 0),
  per_email_max             integer not null default 10 check (per_email_max > 0),
  per_email_window_seconds  integer not null default 3600 check (per_email_window_seconds > 0),
  retention_hours           integer not null default 48 check (retention_hours > 0)
);
insert into public.rate_limit_config (id) values (true);

-- ---------------------------------------------------------------------------
-- Authorization
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;

create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Draw validation (single source of truth, also used to compute 'draft' / 'ready')
-- ---------------------------------------------------------------------------
create or replace function public._draw_preview(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_total        integer;
  v_fixed_pairs  integer;
  v_fixed_people integer;
  v_pool         integer;
  v_status       public.event_status;
  v_issues       text[] := '{}';
begin
  select status into v_status from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;

  select count(*) into v_total from public.participants where event_id = p_event_id;
  select count(*) into v_fixed_pairs from public.fixed_pairs where event_id = p_event_id;
  select count(distinct pid) into v_fixed_people from (
    select participant_a_id as pid from public.fixed_pairs where event_id = p_event_id
    union all
    select participant_b_id from public.fixed_pairs where event_id = p_event_id
  ) s;
  v_pool := v_total - v_fixed_people;

  if v_total < 2 then
    v_issues := array_append(v_issues, 'At least 2 participants are required.'::text);
  end if;
  if v_total % 2 <> 0 then
    v_issues := array_append(v_issues, format('Total participant count (%s) is odd. Mutual pairing needs an even number.', v_total)::text);
  end if;
  if v_pool % 2 <> 0 then
    v_issues := array_append(v_issues, format('Random pool (%s) is odd after removing fixed pairs.', v_pool)::text);
  end if;
  if v_fixed_people <> v_fixed_pairs * 2 then
    v_issues := array_append(v_issues, 'A participant appears in more than one fixed pair.'::text);
  end if;

  return jsonb_build_object(
    'totalParticipants', v_total,
    'fixedPairCount', v_fixed_pairs,
    'fixedParticipantCount', v_fixed_people,
    'randomPoolCount', v_pool,
    'expectedRandomPairs', v_pool / 2,
    'totalEven', v_total % 2 = 0,
    'poolEven', v_pool % 2 = 0,
    'canDraw', cardinality(v_issues) = 0 and v_status in ('draft', 'ready'),
    'issues', to_jsonb(v_issues),
    'status', v_status
  );
end;
$$;

create or replace function public.draw_preview(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return public._draw_preview(p_event_id);
end;
$$;

create or replace function public._refresh_event_status(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preview jsonb;
begin
  if not exists (select 1 from public.events where id = p_event_id and status in ('draft', 'ready')) then
    return;
  end if;
  v_preview := public._draw_preview(p_event_id);
  update public.events
     set status = case when (v_preview ->> 'canDraw')::boolean then 'ready'::public.event_status
                       else 'draft'::public.event_status end
   where id = p_event_id
     and status in ('draft', 'ready');
end;
$$;

-- ---------------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------------

-- Participants: no insert/delete once the draw has started; no edits at all once locked.
create or replace function public.guard_participant_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.event_status;
begin
  -- Signed-in non-admins are rejected before anything about the event is inspected.
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select status into v_status
    from public.events
   where id = coalesce(new.event_id, old.event_id)
   for update;

  if not found then
    return coalesce(new, old); -- event is being deleted (cascade)
  end if;

  if tg_op = 'UPDATE' and new.event_id <> old.event_id then
    raise exception 'participant_event_immutable' using errcode = 'P0001';
  end if;

  if v_status in ('draw_in_progress', 'completed', 'locked') then
    if tg_op in ('INSERT', 'DELETE') then
      raise exception 'event_draw_already_run: participants cannot be added or removed after the draw'
        using errcode = 'P0001';
    end if;
    if v_status = 'locked'
       and (new.full_name, new.nickname, new.email, new.interests, new.wishlist, new.note)
           is distinct from
           (old.full_name, old.nickname, old.email, old.interests, old.wishlist, old.note) then
      raise exception 'event_locked: participant profiles are frozen' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger participants_guard
  before insert or update or delete on public.participants
  for each row execute function public.guard_participant_change();

create trigger participants_touch
  before update on public.participants
  for each row execute function public.touch_updated_at();

-- Fixed pairs: validate membership; frozen once the draw has started.
create or replace function public.guard_fixed_pair_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.event_status;
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select status into v_status
    from public.events
   where id = coalesce(new.event_id, old.event_id)
   for update;  -- serialises concurrent fixed-pair edits for the event

  if not found then
    return coalesce(new, old);
  end if;

  if v_status in ('draw_in_progress', 'completed', 'locked') then
    raise exception 'event_draw_already_run: fixed pairs cannot change after the draw' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'fixed_pair_immutable: delete and re-create the pair instead' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' and exists (
    select 1 from public.fixed_pairs f
     where f.event_id = new.event_id
       and (f.participant_a_id in (new.participant_a_id, new.participant_b_id)
         or f.participant_b_id in (new.participant_a_id, new.participant_b_id))
  ) then
    raise exception 'participant_already_fixed: a participant can only be in one fixed pair' using errcode = '23505';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger fixed_pairs_guard
  before insert or update or delete on public.fixed_pairs
  for each row execute function public.guard_fixed_pair_change();

-- Keep draft/ready status in sync with participant & fixed-pair data.
create or replace function public.sync_event_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._refresh_event_status(coalesce(new.event_id, old.event_id));
  return null;
end;
$$;

create trigger participants_sync_status
  after insert or delete on public.participants
  for each row execute function public.sync_event_status();

create trigger fixed_pairs_sync_status
  after insert or delete on public.fixed_pairs
  for each row execute function public.sync_event_status();

-- Events: status may only change through the draw functions.
create or replace function public.guard_event_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status
     and coalesce(current_setting('santa.internal_status_change', true), '') <> 'on' then
    -- allow the automatic draft <-> ready recalculation only
    if not (old.status in ('draft', 'ready') and new.status in ('draft', 'ready')) then
      raise exception 'event_status_protected' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger events_guard
  before update on public.events
  for each row execute function public.guard_event_change();

-- Assignments must be mutual: if A -> B exists then B -> A must exist at commit.
create or replace function public.check_assignment_mutual()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.assignments b
     where b.event_id = new.event_id
       and b.santa_participant_id = new.recipient_participant_id
       and b.recipient_participant_id = new.santa_participant_id
  ) then
    raise exception 'assignment_not_mutual' using errcode = '23514';
  end if;
  return null;
end;
$$;

create constraint trigger assignments_mutual
  after insert or update on public.assignments
  deferrable initially deferred
  for each row execute function public.check_assignment_mutual();

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------
create or replace function public._draw_summary(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', d.status,
    'participantCount', d.participant_count,
    'fixedPairCount', d.fixed_pair_count,
    'randomPairCount', d.random_pair_count,
    'createdAt', d.created_at,
    'completedAt', d.completed_at,
    'lockedAt', d.locked_at
  )
  from public.draws d
  where d.event_id = p_event_id;
$$;

-- Runs the draw atomically. Returns metadata only — never the assignment mapping.
create or replace function public.run_draw(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status   public.event_status;
  v_preview  jsonb;
  v_draw_id  uuid;
  v_total    integer;
  v_fixed    integer;
  v_random   integer;
  v_count    integer;
begin
  perform public.assert_admin();

  -- Row lock: concurrent draw requests queue here; later ones see 'completed'.
  select status into v_status from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;

  if v_status in ('draw_in_progress', 'completed', 'locked') then
    return jsonb_build_object('created', false, 'eventStatus', v_status, 'draw', public._draw_summary(p_event_id));
  end if;

  v_preview := public._draw_preview(p_event_id);
  if not (v_preview ->> 'canDraw')::boolean then
    raise exception 'draw_invalid: %', array_to_string(array(select jsonb_array_elements_text(v_preview -> 'issues')), ' ')
      using errcode = 'P0001';
  end if;

  v_total  := (v_preview ->> 'totalParticipants')::integer;
  v_fixed  := (v_preview ->> 'fixedPairCount')::integer;
  v_random := (v_preview ->> 'expectedRandomPairs')::integer;

  perform set_config('santa.internal_status_change', 'on', true);
  update public.events set status = 'draw_in_progress' where id = p_event_id;

  insert into public.draws (event_id, status, participant_count, fixed_pair_count, random_pair_count, created_by)
  values (p_event_id, 'in_progress', v_total, v_fixed, v_random, auth.uid())
  returning id into v_draw_id;

  -- 1. Fixed mutual pairs
  insert into public.assignments (event_id, draw_id, santa_participant_id, recipient_participant_id, source)
  select f.event_id, v_draw_id, f.participant_a_id, f.participant_b_id, 'fixed' from public.fixed_pairs f where f.event_id = p_event_id
  union all
  select f.event_id, v_draw_id, f.participant_b_id, f.participant_a_id, 'fixed' from public.fixed_pairs f where f.event_id = p_event_id;

  -- 2. Random pool: shuffle with gen_random_uuid() (backed by the server CSPRNG),
  --    then pair adjacent participants (0,1), (2,3), ...
  with pool as materialized (
    select p.id, row_number() over (order by gen_random_uuid()) - 1 as rn
      from public.participants p
     where p.event_id = p_event_id
       and not exists (
         select 1 from public.fixed_pairs f
          where f.event_id = p_event_id
            and (f.participant_a_id = p.id or f.participant_b_id = p.id)
       )
  ),
  pairs as (
    select a.id as x, b.id as y
      from pool a
      join pool b on b.rn = a.rn + 1
     where a.rn % 2 = 0
  )
  insert into public.assignments (event_id, draw_id, santa_participant_id, recipient_participant_id, source)
  select p_event_id, v_draw_id, x, y, 'random' from pairs
  union all
  select p_event_id, v_draw_id, y, x, 'random' from pairs;

  -- 3. Validate before committing (constraints also enforce most of this)
  select count(*) into v_count from public.assignments where event_id = p_event_id;
  if v_count <> v_total then
    raise exception 'draw_failed: expected % assignments, got %', v_total, v_count using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.participants p
     where p.event_id = p_event_id
       and not exists (select 1 from public.assignments a where a.santa_participant_id = p.id and a.event_id = p_event_id)
  ) then
    raise exception 'draw_failed: participant without assignment' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.assignments a
     where a.event_id = p_event_id
       and not exists (
         select 1 from public.assignments b
          where b.event_id = a.event_id
            and b.santa_participant_id = a.recipient_participant_id
            and b.recipient_participant_id = a.santa_participant_id
       )
  ) then
    raise exception 'draw_failed: non-mutual assignment' using errcode = 'P0001';
  end if;

  update public.draws set status = 'completed', completed_at = now() where id = v_draw_id;
  update public.events set status = 'completed' where id = p_event_id;

  return jsonb_build_object('created', true, 'eventStatus', 'completed', 'draw', public._draw_summary(p_event_id));
end;
$$;

create or replace function public.lock_event(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.event_status;
begin
  perform public.assert_admin();
  select status into v_status from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if v_status = 'locked' then
    return jsonb_build_object('eventStatus', 'locked', 'draw', public._draw_summary(p_event_id));
  end if;
  if v_status <> 'completed' then
    raise exception 'lock_requires_completed_draw' using errcode = 'P0001';
  end if;
  perform set_config('santa.internal_status_change', 'on', true);
  update public.draws set status = 'locked', locked_at = now() where event_id = p_event_id;
  update public.events set status = 'locked' where id = p_event_id;
  return jsonb_build_object('eventStatus', 'locked', 'draw', public._draw_summary(p_event_id));
end;
$$;

-- Atomic bulk import. Validates every row first; inserts nothing if any row is invalid.
create or replace function public.import_participants(p_event_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row       jsonb;
  v_idx       integer := 0;
  v_errors    jsonb := '[]'::jsonb;
  v_seen      text[] := '{}';
  v_email     text;
  v_interests text[];
  v_inserted  integer;
begin
  perform public.assert_admin();

  if not exists (select 1 from public.events where id = p_event_id) then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows_must_be_array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 1000 then
    raise exception 'rows_count_out_of_range' using errcode = '22023';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_idx := v_idx + 1;
    v_email := public.normalize_email(v_row ->> 'email');
    v_interests := array(
      select btrim(x) from jsonb_array_elements_text(coalesce(v_row -> 'interests', '[]'::jsonb)) as t(x)
      where btrim(x) <> ''
    );

    if char_length(btrim(coalesce(v_row ->> 'fullName', ''))) not between 1 and 120 then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'fullName', 'message', 'Full name is required (max 120 characters).');
    end if;
    if char_length(btrim(coalesce(v_row ->> 'nickname', ''))) not between 1 and 60 then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'nickname', 'message', 'Nickname is required (max 60 characters).');
    end if;
    if not public.is_valid_email(v_email) then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'email', 'message', 'Email is invalid.');
    elsif v_email = any (v_seen) then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'email', 'message', 'Email is duplicated in this import.');
    elsif exists (select 1 from public.participants where event_id = p_event_id and normalized_email = v_email) then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'email', 'message', 'Email already exists in this event.');
    end if;
    v_seen := v_seen || v_email;
    if not public.interests_valid(v_interests) then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'interests', 'message', 'Provide 1–20 interests (max 80 characters each).');
    end if;
    if char_length(coalesce(v_row ->> 'wishlist', '')) > 1000 then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'wishlist', 'message', 'Wishlist is too long (max 1000).');
    end if;
    if char_length(coalesce(v_row ->> 'note', '')) > 1000 then
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'field', 'note', 'message', 'Note is too long (max 1000).');
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('success', false, 'inserted', 0, 'errors', v_errors);
  end if;

  insert into public.participants (event_id, full_name, nickname, email, interests, wishlist, note)
  select p_event_id,
         btrim(r ->> 'fullName'),
         btrim(r ->> 'nickname'),
         btrim(r ->> 'email'),
         array(select btrim(x) from jsonb_array_elements_text(r -> 'interests') as t(x) where btrim(x) <> ''),
         btrim(coalesce(r ->> 'wishlist', '')),
         btrim(coalesce(r ->> 'note', ''))
    from jsonb_array_elements(p_rows) as r;
  get diagnostics v_inserted = row_count;

  return jsonb_build_object('success', true, 'inserted', v_inserted, 'errors', '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public RPCs
-- ---------------------------------------------------------------------------

-- Public, non-sensitive information about the active event.
create or replace function public.get_public_event()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'description', e.description,
    'eventDate', e.event_date,
    'budgetMin', e.budget_min,
    'budgetMax', e.budget_max,
    'currency', e.currency,
    'revealOpen', e.status in ('completed', 'locked')
  )
  from public.events e
  where e.is_active
  limit 1;
$$;

-- Called ONLY by the reveal-match Edge Function (service_role).
-- p_client_key is a salted hash of the caller IP computed by the Edge Function.
create or replace function public.reveal_match(p_event_id uuid, p_email text, p_client_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg          public.rate_limit_config;
  v_email      text := public.normalize_email(left(coalesce(p_email, ''), 320));
  v_email_key  text;
  v_status     public.event_status;
  v_santa_id   uuid;
  v_recipient  public.participants;
  v_client_cnt integer;
  v_email_cnt  integer;
begin
  if p_client_key is null or char_length(p_client_key) not between 1 and 128 then
    raise exception 'invalid_client_key' using errcode = '22023';
  end if;

  select * into cfg from public.rate_limit_config where id;
  v_email_key := encode(sha256(convert_to(v_email, 'UTF8')), 'hex');

  -- serialise attempts per client so the count cannot be raced
  perform pg_advisory_xact_lock(hashtextextended('reveal:' || p_client_key, 0));

  select count(*) into v_client_cnt from public.reveal_attempts
   where client_key = p_client_key
     and created_at > now() - make_interval(secs => cfg.per_client_window_seconds);
  select count(*) into v_email_cnt from public.reveal_attempts
   where email_key = v_email_key
     and created_at > now() - make_interval(secs => cfg.per_email_window_seconds);

  if v_client_cnt >= cfg.per_client_max or v_email_cnt >= cfg.per_email_max then
    return jsonb_build_object('success', false, 'error', 'rate_limited');
  end if;

  -- opportunistic cleanup of old attempts (uses reveal_attempts_created_idx)
  delete from public.reveal_attempts where created_at < now() - make_interval(hours => cfg.retention_hours);

  select status into v_status from public.events where id = p_event_id;
  if not found then
    insert into public.reveal_attempts (client_key, email_key, success) values (p_client_key, v_email_key, false);
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;
  if v_status not in ('completed', 'locked') then
    -- same answer for every email: does not reveal whether the email exists
    return jsonb_build_object('success', false, 'error', 'not_ready');
  end if;

  if public.is_valid_email(v_email) then
    select id into v_santa_id from public.participants
     where event_id = p_event_id and normalized_email = v_email;
  end if;

  if v_santa_id is null then
    insert into public.reveal_attempts (client_key, email_key, success) values (p_client_key, v_email_key, false);
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;

  select r.* into v_recipient
    from public.assignments a
    join public.participants r on r.id = a.recipient_participant_id
   where a.event_id = p_event_id and a.santa_participant_id = v_santa_id;

  if v_recipient.id is null then
    insert into public.reveal_attempts (client_key, email_key, success) values (p_client_key, v_email_key, false);
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;

  insert into public.reveal_attempts (client_key, email_key, success) values (p_client_key, v_email_key, true);
  update public.participants set first_revealed_at = now() where id = v_santa_id and first_revealed_at is null;

  -- minimal payload: no email, no ids, no assignment data
  return jsonb_build_object(
    'success', true,
    'recipient', jsonb_build_object(
      'fullName', v_recipient.full_name,
      'nickname', v_recipient.nickname,
      'interests', to_jsonb(v_recipient.interests),
      'wishlist', v_recipient.wishlist,
      'note', v_recipient.note
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.admin_users       enable row level security;
alter table public.events            enable row level security;
alter table public.participants      enable row level security;
alter table public.fixed_pairs       enable row level security;
alter table public.draws             enable row level security;
alter table public.assignments       enable row level security;
alter table public.reveal_attempts   enable row level security;
alter table public.rate_limit_config enable row level security;

-- admin_users: a signed-in user may only see their own row (used for "am I admin?")
create policy admin_users_self_select on public.admin_users
  for select to authenticated using (user_id = (select auth.uid()));

create policy events_admin_select on public.events
  for select to authenticated using ((select public.is_admin()));
create policy events_admin_insert on public.events
  for insert to authenticated with check ((select public.is_admin()));
create policy events_admin_update on public.events
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy participants_admin_select on public.participants
  for select to authenticated using ((select public.is_admin()));
create policy participants_admin_insert on public.participants
  for insert to authenticated with check ((select public.is_admin()));
create policy participants_admin_update on public.participants
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy participants_admin_delete on public.participants
  for delete to authenticated using ((select public.is_admin()));

create policy fixed_pairs_admin_select on public.fixed_pairs
  for select to authenticated using ((select public.is_admin()));
create policy fixed_pairs_admin_insert on public.fixed_pairs
  for insert to authenticated with check ((select public.is_admin()));
create policy fixed_pairs_admin_delete on public.fixed_pairs
  for delete to authenticated using ((select public.is_admin()));

create policy draws_admin_select on public.draws
  for select to authenticated using ((select public.is_admin()));

-- assignments, reveal_attempts, rate_limit_config: no policies => no API access.

-- ---------------------------------------------------------------------------
-- Privileges (defence in depth on top of RLS)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.admin_users to authenticated;
grant select on public.events to authenticated;
grant insert (name, description, event_date, budget_min, budget_max, currency) on public.events to authenticated;
grant update (name, description, event_date, budget_min, budget_max, currency) on public.events to authenticated;
grant select, delete on public.participants to authenticated;
grant insert (event_id, full_name, nickname, email, interests, wishlist, note) on public.participants to authenticated;
grant update (full_name, nickname, email, interests, wishlist, note) on public.participants to authenticated;
grant select, delete on public.fixed_pairs to authenticated;
grant insert (event_id, participant_a_id, participant_b_id) on public.fixed_pairs to authenticated;
grant select on public.draws to authenticated;

-- Functions: revoke the default PUBLIC execute grant, then allow explicitly.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.draw_preview(uuid) to authenticated;
grant execute on function public.run_draw(uuid) to authenticated;
grant execute on function public.lock_event(uuid) to authenticated;
grant execute on function public.import_participants(uuid, jsonb) to authenticated;
grant execute on function public.get_public_event() to anon, authenticated;
-- immutable helpers used inside CHECK constraints evaluated for admin writes
grant execute on function public.normalize_email(text) to authenticated;
grant execute on function public.is_valid_email(text) to authenticated;
grant execute on function public.interests_valid(text[]) to authenticated;

revoke execute on function public.reveal_match(uuid, text, text) from public, anon, authenticated;
grant execute on function public.reveal_match(uuid, text, text) to service_role;

-- Future objects in this schema must not become public by default.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
