-- TIKIT database.
-- In Supabase: open SQL Editor, paste this whole file, press Run. It is safe to run again.
--
-- The tables live in their own schema, "tikit", which the web can't reach. The app can only call
-- the tikit_ functions at the bottom, and each one checks the caller's private key first.

-- The clock and the messenger behind reminders. Both come with Supabase.
do $$ begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
exception when others then raise notice 'Reminders need pg_cron and pg_net: %', sqlerrm;
end $$;

create schema if not exists tikit;
create sequence if not exists tikit.rev;

create table if not exists tikit.users (
  id uuid primary key,
  key_hash text not null unique,
  name text not null check (length(name) between 1 and 40),
  handle text not null unique check (handle ~ '^[a-z0-9_.]{3,20}$'),                   -- the username
  card text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20), -- what their QR code holds
  bank text not null default '' check (length(bank) <= 60),
  bank_at timestamptz,
  made_at timestamptz not null default now()
);
-- Someone in a tab. user_id stays empty until that friend joins.
create table if not exists tikit.people (
  id uuid primary key,
  name text not null check (length(name) between 1 and 40),
  user_id uuid references tikit.users(id),
  made_by uuid not null references tikit.users(id),
  rev bigint not null default 0
);
create table if not exists tikit.tabs (
  id uuid primary key,
  kind text not null check (kind in ('pair', 'trip')),
  name text not null default '' check (length(name) <= 60),
  members uuid[] not null,
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  made_by uuid not null references tikit.users(id),
  at timestamptz not null default now(),
  gone boolean not null default false,
  rev bigint not null default 0
);
create table if not exists tikit.entries (
  id uuid primary key,
  tab_id uuid not null references tikit.tabs(id),
  kind text not null check (kind in ('owe', 'split', 'pay', 'swap', 'interest')),
  title text not null default '' check (length(title) <= 80),
  cat text not null default 'misc' check (length(cat) <= 40),
  day date not null,
  cents bigint not null check (cents between 0 and 100000000),
  payer uuid,
  shares jsonb not null default '{}',
  moves jsonb,
  split jsonb,
  scan_by uuid,
  interest jsonb,                          -- the terms, and who has said yes
  "of" uuid references tikit.entries(id),  -- an interest charge points at the tik it's for
  photo boolean not null default false,
  dispute jsonb,
  log jsonb not null default '[]',
  made_by uuid not null references tikit.users(id),
  at timestamptz not null,
  gone timestamptz,
  rev bigint not null default 0
);
create table if not exists tikit.photos (
  entry_id uuid primary key references tikit.entries(id) on delete cascade,
  data text not null
);
create table if not exists tikit.phones (
  endpoint text primary key,
  user_id uuid not null references tikit.users(id) on delete cascade,
  sub jsonb not null,
  tz text not null default 'UTC'
);
create table if not exists tikit.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null references tikit.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  link text not null default '',
  once text unique,
  made_at timestamptz not null default now(),
  sent_at timestamptz
);
-- "Can I share this tab with you?", sent to a username and waiting for a yes.
create table if not exists tikit.asks (
  person_id uuid primary key references tikit.people(id) on delete cascade,
  to_user uuid not null references tikit.users(id) on delete cascade,
  by_user uuid not null references tikit.users(id) on delete cascade,
  at timestamptz not null default now()
);
-- Phones that have just felt a knock. Two at the same moment are probably each other.
create table if not exists tikit.bumps (
  code uuid primary key default gen_random_uuid(),
  user_id uuid not null references tikit.users(id) on delete cascade,
  at timestamptz not null
);
create table if not exists tikit.settings (name text primary key, value jsonb not null);

create index if not exists people_user on tikit.people (user_id);
create index if not exists tabs_members on tikit.tabs using gin (members);
create index if not exists entries_tab on tikit.entries (tab_id);
create index if not exists entries_interest on tikit.entries (id) where interest is not null and gone is null;
create index if not exists notes_waiting on tikit.notes (id) where sent_at is null;

alter table tikit.users enable row level security;
alter table tikit.people enable row level security;
alter table tikit.tabs enable row level security;
alter table tikit.entries enable row level security;
alter table tikit.photos enable row level security;
alter table tikit.phones enable row level security;
alter table tikit.notes enable row level security;
alter table tikit.settings enable row level security;
alter table tikit.asks enable row level security;
alter table tikit.bumps enable row level security;
create index if not exists asks_to on tikit.asks (to_user);

-- Every change gets the next number, so a phone can ask for "everything since number N".
create or replace function tikit.stamp() returns trigger language plpgsql set search_path = '' as $$
begin
  new.rev := nextval('tikit.rev');
  return new;
end $$;
create or replace trigger people_stamp before insert or update on tikit.people for each row execute function tikit.stamp();
create or replace trigger tabs_stamp before insert or update on tikit.tabs for each row execute function tikit.stamp();
create or replace trigger entries_stamp before insert or update on tikit.entries for each row execute function tikit.stamp();

-- ---------- small helpers ----------
create or replace function tikit.hash(k text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(k, 'UTF8')), 'hex') $$;

create or replace function tikit.who(k text) returns uuid language sql stable set search_path = '' as
$$ select id from tikit.users where length(k) >= 20 and key_hash = tikit.hash(k) $$;

create or replace function tikit.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as
$$ select (extract(epoch from t) * 1000)::bigint $$;

create or replace function tikit.money(c bigint) returns text language sql immutable set search_path = '' as
$$ select '$' || case when c % 100 = 0 then trim(to_char(c / 100, 'FM999,999,990')) else trim(to_char(c / 100.0, 'FM999,999,990.00')) end $$;

create or replace function tikit.clean(s text, n int) returns text language sql immutable set search_path = '' as
$$ select left(trim(regexp_replace(coalesce(s, ''), '[[:cntrl:]]+', ' ', 'g')), n) $$;

-- "Sam B" becomes @samb, or @samb2 if that's gone.
create or replace function tikit.free_handle(n text) returns text language plpgsql set search_path = '' as $$
declare
  base text := left(regexp_replace(lower(n), '[^a-z0-9]+', '', 'g'), 14);
  h text; i int := 1;
begin
  if length(base) < 3 then base := base || 'tik'; end if;
  h := base;
  while exists (select 1 from tikit.users where handle = h) loop i := i + 1; h := base || i; end loop;
  return h;
end $$;
create or replace function tikit.sign_up(me uuid, k text, n text) returns uuid language plpgsql set search_path = '' as $$
begin
  if length(k) < 20 or tikit.clean(n, 40) = '' or me is null then raise exception 'Pick a name first'; end if;
  insert into tikit.users (id, key_hash, name, handle) values (me, tikit.hash(k), tikit.clean(n, 40), tikit.free_handle(n));
  return me;
end $$;

create or replace function tikit.my_tabs(me uuid) returns setof uuid language sql stable set search_path = '' as $$
  select t.id from tikit.tabs t
  where exists (select 1 from tikit.people p where p.user_id = me and p.id = any (t.members))
$$;
create or replace function tikit.me_in(me uuid, m uuid[]) returns uuid language sql stable set search_path = '' as
$$ select id from tikit.people where user_id = me and id = any (m) limit 1 $$;

create or replace function tikit.tell(whom uuid, title text, body text, link text, once text default null) returns void
language sql set search_path = '' as $$
  insert into tikit.notes (user_id, title, body, link, once)
  values (whom, left(title, 90), left(body, 180), link, once)
  on conflict (once) do nothing
$$;

-- When someone new can see a tab, renumber everything in it so their phone fetches it all.
create or replace function tikit.touch(tab uuid) returns void language plpgsql set search_path = '' as $$
begin
  update tikit.tabs set gone = gone where id = tab;
  update tikit.entries set gone = gone where tab_id = tab;
  update tikit.people p set name = p.name from tikit.tabs t where t.id = tab and p.id = any (t.members);
end $$;

-- What an entry does, as "from owes to". Disputed, unscanned and deleted entries do nothing.
create or replace function tikit.debts(e tikit.entries) returns table (from_id uuid, to_id uuid, cents bigint)
language sql stable set search_path = '' as $$
  select s.key::uuid, e.payer, s.value::bigint
  from jsonb_each_text(e.shares) s
  where e.kind <> 'swap' and s.key::uuid <> e.payer and s.value::bigint > 0
    and e.gone is null and e.dispute is null and e.scan_by is null
    -- Interest stops counting if the tik it's on is disputed or deleted.
    and (e.kind <> 'interest' or exists (select 1 from tikit.entries f where f.id = e."of" and f.gone is null and f.dispute is null))
  union all
  select (m ->> 'from')::uuid, (m ->> 'to')::uuid, (m ->> 'cents')::bigint
  from jsonb_array_elements(coalesce(e.moves, '[]')) m
  where e.kind = 'swap' and e.gone is null and e.dispute is null
$$;

create or replace function tikit.key(person uuid) returns uuid language sql stable set search_path = '' as
$$ select coalesce(user_id, id) from tikit.people where id = person $$;

-- ---------- interest ----------
-- Terms look like { rate, every, by, at, ok: { person: when they said yes }, done: { person: charges so far } }.
create or replace function tikit.runs_from(e tikit.entries, person uuid) returns timestamptz language sql immutable set search_path = '' as $$
  select case when coalesce((e.interest -> 'ok' ->> e.payer::text)::bigint, 0) > 0 and coalesce((e.interest -> 'ok' ->> person::text)::bigint, 0) > 0
    then to_timestamp(greatest((e.interest -> 'ok' ->> e.payer::text)::bigint, (e.interest -> 'ok' ->> person::text)::bigint) / 1000.0) end
$$;
create or replace function tikit.due_at(t0 timestamptz, every text, n int) returns timestamptz language sql immutable set search_path = '' as $$
  select case when every = 'month' then ((t0 at time zone 'UTC') + make_interval(months => n)) at time zone 'UTC' else t0 + make_interval(hours => 168 * n) end
$$;

create or replace view tikit.running as
  select e.id, e.at, e.payer, p.key::uuid as person, p.value::bigint as share, e.interest ->> 'every' as every,
    tikit.runs_from(e, p.key::uuid) as since, coalesce((e.interest -> 'done' ->> p.key)::int, 0) as done
  from tikit.entries e join tikit.tabs t on t.id = e.tab_id and not t.gone cross join lateral jsonb_each_text(e.shares) p
  where e.interest is not null and e.gone is null and p.key::uuid <> e.payer and p.value::bigint > 0 and tikit.runs_from(e, p.key::uuid) is not null;

-- Adds every charge that has fallen due. Each is on the tik's amount, or on what's still owed between the two
-- people if that's less. With interest on several tiks, the oldest takes its part of what's owed first.
create or replace function tikit.accrue(t_now timestamptz default now()) returns void language plpgsql set search_path = '' as $$
declare r record; o record; e tikit.entries; lender uuid; ower uuid; owed bigint; c bigint;
begin
  if not exists (select 1 from tikit.running v where tikit.due_at(v.since, v.every, v.done + 1) <= t_now) then return; end if;
  perform pg_advisory_xact_lock(74154);
  for r in select v.*, g.n, tikit.due_at(v.since, v.every, g.n) as due from tikit.running v
           cross join lateral generate_series(v.done + 1, ceil(extract(epoch from t_now - v.since) / 604800)::int + 1) g(n)
           where tikit.due_at(v.since, v.every, g.n) <= t_now order by due, v.at, v.id loop
    select * into e from tikit.entries where id = r.id;
    if e.dispute is null and e.scan_by is null then
      lender := tikit.key(e.payer);
      ower := tikit.key(r.person);
      select coalesce(sum(case when tikit.key(d.from_id) = ower and tikit.key(d.to_id) = lender then d.cents
                               when tikit.key(d.from_id) = lender and tikit.key(d.to_id) = ower then -d.cents else 0 end), 0) into owed
      from tikit.entries x join tikit.tabs t on t.id = x.tab_id and not t.gone cross join lateral tikit.debts(x) d where x.at < r.due;
      for o in select v.share from tikit.running v join tikit.entries x on x.id = v.id
               where x.dispute is null and x.scan_by is null and (v.at, v.id) < (e.at, e.id)
                 and tikit.key(v.payer) = lender and tikit.key(v.person) = ower and v.since < r.due loop
        owed := owed - least(o.share, greatest(0, owed));
      end loop;
      c := round(least(r.share, greatest(0, owed)) * (e.interest ->> 'rate')::numeric / 100);
      if c > 0 then
        insert into tikit.entries (id, tab_id, kind, "of", title, cat, day, cents, payer, shares, made_by, at)
        values (md5(e.id::text || r.person || r.n)::uuid, e.tab_id, 'interest', e.id, e.title, e.cat, (r.due at time zone 'UTC')::date, c,
          e.payer, jsonb_build_object(r.person, c), coalesce((select user_id from tikit.people where id = e.payer), e.made_by), r.due)
        on conflict (id) do nothing;
        if r.due > t_now - interval '1 day' then
          perform tikit.tell(p.user_id, 'Interest on ' || coalesce(nullif(e.title, ''), 'a tik') || ': ' || tikit.money(c), 'You agreed to '
            || (e.interest ->> 'rate') || '% a ' || (e.interest ->> 'every'), 'entry-' || e.id) from tikit.people p where p.id = r.person and p.user_id is not null;
        end if;
      end if;
    end if;
    update tikit.entries set interest = jsonb_set(interest, '{done}', coalesce(interest -> 'done', '{}') || jsonb_build_object(r.person, r.n)) where id = e.id;
  end loop;
end $$;

-- ---------- checking what a phone sends ----------
create or replace function tikit.check_entry(t tikit.tabs, x jsonb) returns void language plpgsql set search_path = '' as $$
declare
  k text := x ->> 'kind';
  total bigint := (x ->> 'cents')::bigint;
  shares jsonb := coalesce(x -> 'shares', '{}');
  waiting boolean := x ->> 'scanBy' is not null;
begin
  if k = 'interest' then raise exception 'Interest is added by itself'; end if;
  if waiting and not ((x ->> 'scanBy')::uuid = any (t.members)) then raise exception 'That person isn''t in this tab'; end if;
  if k = 'swap' then
    if exists (select 1 from jsonb_array_elements(x -> 'moves') m
               where (m ->> 'cents')::bigint <= 0 or m ->> 'from' = m ->> 'to'
                  or not (m ->> 'from')::uuid = any (t.members) or not (m ->> 'to')::uuid = any (t.members))
    then raise exception 'Those moves don''t fit this group'; end if;
    -- Swapping who pays whom must never leave anyone better or worse off.
    if exists (select 1 from (
        select m ->> 'from' as who, -(m ->> 'cents')::bigint as c from jsonb_array_elements(x -> 'moves') m
        union all select m ->> 'to', (m ->> 'cents')::bigint from jsonb_array_elements(x -> 'moves') m) z
      group by who having sum(c) <> 0) then raise exception 'Those moves don''t balance'; end if;
    return;
  end if;
  if x ->> 'payer' is null or not (x ->> 'payer')::uuid = any (t.members) then raise exception 'Whoever paid isn''t in this tab'; end if;
  if exists (select 1 from jsonb_each_text(shares) s where not s.key::uuid = any (t.members) or s.value::bigint < 0)
  then raise exception 'Someone in that split isn''t in this tab'; end if;
  if waiting and k = 'split' then return; end if;
  if total <= 0 then raise exception 'The amount is missing'; end if;
  if (select coalesce(sum(value::bigint), 0) from jsonb_each_text(shares)) <> total then raise exception 'The split doesn''t add up'; end if;
  if k in ('owe', 'pay') and shares ? (x ->> 'payer') then raise exception 'Nobody can owe themselves'; end if;
  if k = 'pay' and (select count(*) from jsonb_object_keys(shares)) <> 1 then raise exception 'A payment goes to one person'; end if;
end $$;

-- Tell everyone else on the tab what an entry means for them.
create or replace function tikit.tell_entry(me uuid, t tikit.tabs, e tikit.entries, fresh boolean) returns void
language plpgsql set search_path = '' as $$
declare
  who record;
  mine text := (select name from tikit.users where id = me);
  what text := coalesce(nullif(e.title, ''), 'a tik');
  c bigint;
begin
  for who in select p.id, p.user_id from tikit.people p where p.id = any (t.members) and p.user_id is not null and p.user_id <> me loop
    if e.scan_by = who.id then
      perform tikit.tell(who.user_id, 'You''re scanning the receipt', what || case when e.cents > 0 then ', ' || tikit.money(e.cents) else '' end, 'entry-' || e.id);
      continue;
    end if;
    select coalesce(sum(case when d.to_id = who.id then d.cents else -d.cents end), 0) into c
    from tikit.debts(e) d where who.id in (d.from_id, d.to_id);
    continue when c = 0;
    if e.kind = 'pay' then
      perform tikit.tell(who.user_id, case when c < 0 then mine || ' paid you ' || tikit.money(-c) else mine || ' marked your ' || tikit.money(c) || ' as paid' end, '', 'entry-' || e.id);
    elsif e.kind <> 'swap' then
      perform tikit.tell(who.user_id, mine || case when fresh then ' added ' else ' changed ' end || what,
        case when c > 0 then 'You''re owed ' || tikit.money(c) else 'You owe ' || tikit.money(-c) end, 'entry-' || e.id);
    end if;
  end loop;
end $$;

-- ---------- one change from one phone ----------
create or replace function tikit.apply(me uuid, op jsonb) returns void language plpgsql set search_path = '' as $$
declare
  t tikit.tabs; e tikit.entries; old tikit.entries; x jsonb; ids uuid[]; pid uuid; target uuid; r record; mine text; what text; terms jsonb; rate numeric;
begin
  case op ->> 't'
  when 'bank' then
    update tikit.users set bank = tikit.clean(op ->> 'bank', 60), bank_at = now() where id = me;

  when 'me' then
    update tikit.users set name = tikit.clean(op ->> 'name', 40) where id = me;
    update tikit.people set name = tikit.clean(op ->> 'name', 40) where user_id = me;

  when 'handle' then
    if lower(op ->> 'handle') !~ '^[a-z0-9_.]{3,20}$' then raise exception 'Usernames are 3 to 20 letters, numbers, dots or underscores'; end if;
    if exists (select 1 from tikit.users where handle = lower(op ->> 'handle') and id <> me) then raise exception 'That username is taken'; end if;
    update tikit.users set handle = lower(op ->> 'handle') where id = me;

  when 'card' then -- a fresh QR code, so old copies of it stop working
    update tikit.users set card = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) where id = me;

  when 'ask' then
    pid := (op ->> 'person')::uuid;
    target := (op ->> 'uid')::uuid;
    if not exists (select 1 from tikit.people where id = pid and made_by = me and user_id is null) or target = me
      or not exists (select 1 from tikit.users where id = target) then raise exception 'That person can''t be asked'; end if;
    if exists (select 1 from tikit.tabs s join tikit.people p on p.id = any (s.members) where pid = any (s.members) and p.user_id = target)
    then raise exception 'They''re already in that tab'; end if;
    if (select count(*) from tikit.asks where by_user = me) >= 40 then raise exception 'You have a lot of people still to answer. Wait for a few first'; end if;
    insert into tikit.asks (person_id, to_user, by_user) values (pid, target, me)
    on conflict (person_id) do update set to_user = excluded.to_user, at = now();
    perform tikit.tell(target, (select name from tikit.users where id = me) || ' wants to share a tab with you', 'Accept it in TIKIT', 'home');

  when 'yes', 'no' then
    pid := (op ->> 'person')::uuid;
    if not exists (select 1 from tikit.asks a where a.person_id = pid and (a.to_user = me or (a.by_user = me and op ->> 't' = 'no')))
    then raise exception 'That''s already been answered'; end if;
    select by_user into target from tikit.asks where person_id = pid;
    delete from tikit.asks where person_id = pid;
    if op ->> 't' = 'yes' then
      if exists (select 1 from tikit.tabs s where pid = any (s.members) and s.id in (select tikit.my_tabs(me))) then raise exception 'You''re already in that tab'; end if;
      update tikit.people set user_id = me, name = (select name from tikit.users where id = me) where id = pid and user_id is null;
      for r in select id from tikit.tabs where pid = any (members) loop perform tikit.touch(r.id); end loop;
      perform tikit.tell(target, (select name from tikit.users where id = me) || ' accepted your tab', '', '');
    end if;

  when 'person' then
    insert into tikit.people (id, name, user_id, made_by)
    values ((op ->> 'id')::uuid, tikit.clean(op ->> 'name', 40), case when (op ->> 'self')::boolean then me end, me)
    on conflict (id) do update set name = excluded.name where people.made_by = me and people.user_id is null;

  when 'tab' then
    ids := array(select value::uuid from jsonb_array_elements_text(op -> 'members'));
    if cardinality(ids) > 60 or (op ->> 'kind' = 'pair' and cardinality(ids) <> 2) then raise exception 'That tab has the wrong number of people'; end if;
    if tikit.me_in(me, ids) is null then raise exception 'You have to be in your own tab'; end if;
    if exists (select 1 from unnest(ids) i where not exists (
        select 1 from tikit.people p where p.id = i and (p.made_by = me or p.user_id = me or exists (
          select 1 from tikit.tabs s where s.id in (select tikit.my_tabs(me)) and i = any (s.members)))))
    then raise exception 'You can only add people you know'; end if;
    insert into tikit.tabs (id, kind, name, members, made_by)
    values ((op ->> 'id')::uuid, op ->> 'kind', tikit.clean(op ->> 'name', 60), ids, me) on conflict (id) do nothing;
    perform tikit.touch((op ->> 'id')::uuid);

  when 'rename', 'add', 'drop' then
    select * into t from tikit.tabs where id = (op ->> 'id')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    if op ->> 't' = 'rename' then
      update tikit.tabs set name = tikit.clean(op ->> 'name', 60) where id = t.id;
    elsif op ->> 't' = 'drop' then
      if t.made_by <> me then raise exception 'Only whoever made this can remove it'; end if;
      update tikit.tabs set gone = true where id = t.id;
    else
      pid := (op ->> 'person')::uuid;
      if t.kind <> 'trip' or cardinality(t.members) >= 60 then raise exception 'That person can''t be added'; end if;
      if not exists (select 1 from tikit.people p where p.id = pid and (p.made_by = me or exists (
          select 1 from tikit.tabs s where s.id in (select tikit.my_tabs(me)) and pid = any (s.members))))
      then raise exception 'You can only add people you know'; end if;
      if not pid = any (t.members) then
        update tikit.tabs set members = members || pid where id = t.id;
        perform tikit.touch(t.id);
      end if;
    end if;

  when 'entry' then
    x := op -> 'e';
    select * into t from tikit.tabs where id = (x ->> 'tab')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    perform tikit.check_entry(t, x);
    select * into old from tikit.entries where id = (x ->> 'id')::uuid;
    if old.id is null then
      insert into tikit.entries (id, tab_id, kind, title, cat, day, cents, payer, shares, moves, split, scan_by, photo, made_by, at)
      values ((x ->> 'id')::uuid, t.id, x ->> 'kind', tikit.clean(x ->> 'title', 80), tikit.clean(x ->> 'cat', 40), (x ->> 'day')::date,
        (x ->> 'cents')::bigint, (x ->> 'payer')::uuid, coalesce(x -> 'shares', '{}'), nullif(x -> 'moves', 'null'), nullif(x -> 'split', 'null'),
        (x ->> 'scanBy')::uuid, coalesce((x ->> 'photo')::boolean, false), me,
        least(now(), to_timestamp((x ->> 'at')::bigint / 1000.0)))
      returning * into e;
      perform tikit.tell_entry(me, t, e, true);
    else
      if old.tab_id <> t.id or old.gone is not null then raise exception 'That tik has been deleted'; end if;
      if old.kind in ('pay', 'swap', 'interest') then raise exception 'That can''t be changed, only deleted'; end if;
      -- Whoever added it can change it. Anyone on the tab can fill in a receipt that's still waiting.
      if old.made_by <> me and (old.scan_by is null or (x ->> 'payer')::uuid <> old.payer or x ->> 'kind' <> old.kind)
      then raise exception 'Only whoever added a tik can change it'; end if;
      update tikit.entries set
        kind = x ->> 'kind', title = tikit.clean(x ->> 'title', 80), cat = tikit.clean(x ->> 'cat', 40), day = (x ->> 'day')::date,
        cents = (x ->> 'cents')::bigint, payer = (x ->> 'payer')::uuid, shares = coalesce(x -> 'shares', '{}'),
        split = nullif(x -> 'split', 'null'), scan_by = (x ->> 'scanBy')::uuid, photo = photo or coalesce((x ->> 'photo')::boolean, false),
        dispute = null,
        -- Changing the money means both people have to agree to the interest again.
        interest = case when old.interest is null or (old.cents, old.payer, old.shares) is not distinct from
            ((x ->> 'cents')::bigint, (x ->> 'payer')::uuid, coalesce(x -> 'shares', '{}')) then old.interest
          else old.interest || jsonb_build_object('done', '{}'::jsonb, 'by', me, 'at', tikit.ms(now()),
            'ok', jsonb_build_object(coalesce(tikit.me_in(me, t.members), me), tikit.ms(now()))) end,
        log = log || jsonb_build_object('at', tikit.ms(now()), 'by', me, 'was', jsonb_build_object(
          'title', old.title, 'cat', old.cat, 'day', old.day, 'cents', old.cents, 'payer', old.payer, 'shares', old.shares,
          'scanBy', old.scan_by, 'dispute', old.dispute))
      where id = old.id returning * into e;
      if (old.title, old.cents, old.payer, old.shares, old.scan_by, old.dispute) is distinct from (e.title, e.cents, e.payer, e.shares, e.scan_by, e.dispute)
      then perform tikit.tell_entry(me, t, e, false); end if;
    end if;

  when 'scan', 'dispute', 'clear', 'delete' then
    select n.* into e from tikit.entries n where n.id = (op ->> 'id')::uuid and n.tab_id in (select tikit.my_tabs(me)) and n.gone is null;
    if e.id is null then raise exception 'That tik has been deleted'; end if;
    select * into t from tikit.tabs where id = e.tab_id;
    if op ->> 't' = 'delete' then
      if e.made_by <> me then raise exception 'Only whoever added a tik can delete it'; end if;
      update tikit.entries set gone = now() where id = e.id;
      for r in select user_id from tikit.people where id = any (t.members) and user_id is not null and user_id <> me loop
        perform tikit.tell(r.user_id, (select name from tikit.users where id = me) || ' deleted ' || coalesce(nullif(e.title, ''), 'a tik'), '', 'tab-' || t.id);
      end loop;
    elsif op ->> 't' = 'scan' then
      if e.scan_by is null then raise exception 'That receipt is already done'; end if;
      if not (op ->> 'who')::uuid = any (t.members) then raise exception 'That person isn''t in this tab'; end if;
      update tikit.entries set scan_by = (op ->> 'who')::uuid where id = e.id returning * into e;
      perform tikit.tell_entry(me, t, e, false);
    elsif op ->> 't' = 'dispute' then
      if e.dispute is not null then return; end if;
      update tikit.entries set dispute = jsonb_build_object('by', me, 'note', tikit.clean(op ->> 'note', 200), 'at', tikit.ms(now()))
      where id = e.id;
      if e.made_by <> me then
        perform tikit.tell(e.made_by, (select name from tikit.users where id = me) || ' disputed ' || coalesce(nullif(e.title, ''), 'your tik'),
          coalesce(nullif(tikit.clean(op ->> 'note', 200), ''), 'It''s paused until you two sort it out'), 'entry-' || e.id);
      end if;
    else
      if e.dispute is null then return; end if;
      if (e.dispute ->> 'by')::uuid <> me then raise exception 'Only whoever disputed it can clear it'; end if;
      update tikit.entries set dispute = null,
        log = log || jsonb_build_object('at', tikit.ms(now()), 'by', me, 'was', jsonb_build_object('dispute', e.dispute))
      where id = e.id;
      if e.made_by <> me then
        perform tikit.tell(e.made_by, (select name from tikit.users where id = me) || ' cleared the dispute on ' || coalesce(nullif(e.title, ''), 'your tik'), 'It counts again', 'entry-' || e.id);
      end if;
    end if;

  when 'interest', 'agree', 'refuse', 'stop' then
    select n.* into e from tikit.entries n where n.id = (op ->> 'id')::uuid and n.tab_id in (select tikit.my_tabs(me)) and n.gone is null;
    if e.id is null then raise exception 'That tik has been deleted'; end if;
    select * into t from tikit.tabs where id = e.tab_id;
    pid := tikit.me_in(me, t.members);
    select name into mine from tikit.users where id = me;
    what := coalesce(nullif(e.title, ''), 'a tik');
    if e.kind not in ('owe', 'split') or (pid is distinct from e.payer and coalesce((e.shares ->> pid::text)::bigint, 0) = 0)
    then raise exception 'Only the people on a tik can agree interest on it'; end if;
    terms := e.interest;
    if op ->> 't' = 'interest' then
      rate := (op ->> 'rate')::numeric;
      if e.dispute is not null or e.scan_by is not null then raise exception 'Sort this tik out first'; end if;
      if exists (select 1 from tikit.running v where v.id = e.id) then raise exception 'Stop the interest that''s running first'; end if;
      if rate is null or rate <= 0 or rate > 100 or op ->> 'every' not in ('week', 'month') then raise exception 'Pick a rate first'; end if;
      terms := jsonb_build_object('rate', rate, 'every', op ->> 'every', 'by', me, 'at', tikit.ms(now()), 'ok', jsonb_build_object(pid, tikit.ms(now())), 'done', '{}'::jsonb);
      mine := mine || ' wants interest on ' || what;
      what := rate || '% a ' || (op ->> 'every') || '. It only starts if you agree';
    elsif terms is null then raise exception 'There''s no interest on that tik now';
    elsif op ->> 't' = 'agree' then
      -- Agreeing is to the terms that were on the screen, never to ones that changed since.
      if (op ->> 'rate')::numeric is distinct from (terms ->> 'rate')::numeric or op ->> 'every' is distinct from terms ->> 'every'
        or (op ->> 'cents')::bigint is distinct from e.cents then raise exception 'The terms have changed. Have another look first'; end if;
      terms := jsonb_set(terms, array['ok', pid::text], to_jsonb(tikit.ms(now())));
      mine := mine || ' agreed to interest on ' || what;
      what := (terms ->> 'rate') || '% a ' || (terms ->> 'every') || ', starting today';
    elsif op ->> 't' = 'refuse' then
      if tikit.runs_from(e, pid) is not null then raise exception 'You''ve already agreed to that'; end if;
      terms := jsonb_set(terms, array['ok', pid::text], '0');
      if pid = e.payer or not exists (select 1 from jsonb_each_text(e.shares) s where s.key::uuid <> e.payer and s.value::bigint > 0 and terms -> 'ok' ->> s.key is distinct from '0')
      then terms := null; end if;
      mine := mine || ' said no to interest on ' || what;
      what := '';
    else
      if exists (select 1 from tikit.running v where v.id = e.id) and pid <> e.payer then raise exception 'Only whoever is owed can stop it'; end if;
      terms := null;
      mine := mine || ' stopped the interest on ' || what;
      what := 'What''s been added so far stays';
    end if;
    update tikit.entries set interest = terms,
      log = log || jsonb_build_object('at', tikit.ms(now()), 'by', me, 'did', op ->> 't', 'rate', coalesce(terms, e.interest) -> 'rate', 'every', coalesce(terms, e.interest) -> 'every')
    where id = e.id;
    for r in select user_id from tikit.people where user_id is not null and user_id <> me
        and (id = e.payer or (id = any (t.members) and coalesce((e.shares ->> id::text)::bigint, 0) > 0)) loop
      perform tikit.tell(r.user_id, mine, what, 'entry-' || e.id);
    end loop;

  when 'restore' then
    update tikit.entries set gone = null where id = (op ->> 'id')::uuid and made_by = me and tab_id in (select tikit.my_tabs(me));

  when 'link' then
    -- Give a tab you started on your own to a friend who has since joined.
    pid := (op ->> 'person')::uuid;
    target := (op ->> 'uid')::uuid;
    if not exists (select 1 from tikit.people where id = pid and made_by = me and user_id is null) then raise exception 'That tab already belongs to someone'; end if;
    if target = me or not exists (select 1 from tikit.people p join tikit.tabs s on p.id = any (s.members)
        where p.user_id = target and s.id in (select tikit.my_tabs(me))) then raise exception 'You can only link friends you share a tab with'; end if;
    if exists (select 1 from tikit.tabs s join tikit.people p on p.id = any (s.members) where pid = any (s.members) and p.user_id = target)
    then raise exception 'They''re already in that tab'; end if;
    update tikit.people set user_id = target, name = (select name from tikit.users where id = target) where id = pid;
    for r in select id from tikit.tabs where pid = any (members) loop perform tikit.touch(r.id); end loop;
    perform tikit.tell(target, (select name from tikit.users where id = me) || ' shared your tab', 'Open TIKIT to see it', '');

  when 'unlink' then
    -- A friend has a new phone: free their name so the invite link works for them again.
    pid := (op ->> 'person')::uuid;
    if not exists (select 1 from tikit.tabs s where pid = any (s.members) and s.made_by = me)
      or exists (select 1 from tikit.people where id = pid and user_id = me) then raise exception 'You can''t do that for this person'; end if;
    update tikit.people set user_id = null, made_by = me where id = pid;
  else
    raise exception 'Unknown change';
  end case;
end $$;

-- ---------- everything a phone hasn't seen yet ----------
create or replace function tikit.changes(me uuid, since bigint) returns jsonb language sql stable set search_path = '' as $$
  with t as (select s.* from tikit.tabs s where s.id in (select tikit.my_tabs(me))),
  p as (select q.* from tikit.people q where q.rev > since and (q.made_by = me or q.user_id = me or exists (select 1 from t where q.id = any (t.members)))),
  e as (select n.* from tikit.entries n where n.rev > since and n.tab_id in (select id from t))
  select jsonb_build_object(
    'who', me,
    'name', (select name from tikit.users where id = me),
    'bank', (select bank from tikit.users where id = me),
    'handle', (select handle from tikit.users where id = me),
    'card', (select card from tikit.users where id = me),
    'asks', coalesce((select jsonb_agg(jsonb_build_object('person', a.person_id, 'name', u.name, 'handle', u.handle,
        'group', (select s.name from tikit.tabs s where a.person_id = any (s.members) and s.kind = 'trip' and not s.gone limit 1)) order by a.at)
      from tikit.asks a join tikit.users u on u.id = a.by_user where a.to_user = me), '[]'),
    'asked', coalesce((select jsonb_agg(person_id) from tikit.asks where by_user = me), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'uid', user_id, 'by', made_by,
      'handle', (select u.handle from tikit.users u where u.id = p.user_id))) from p), '[]'),
    'tabs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name, 'members', to_jsonb(members), 'code', code,
      'by', made_by, 'at', tikit.ms(at), 'gone', gone)) from t where rev > since), '[]'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'tab', tab_id, 'kind', kind, 'title', title, 'cat', cat, 'day', day,
      'cents', cents, 'payer', payer, 'shares', shares, 'moves', moves, 'split', split, 'scanBy', scan_by, 'interest', interest, 'of', "of", 'photo', photo, 'dispute', dispute,
      'log', log, 'by', made_by, 'at', tikit.ms(at), 'gone', case when gone is null then null else tikit.ms(gone) end)) from e), '[]'),
    'cursor', greatest(since, (select max(rev) from p), (select max(rev) from t), (select max(rev) from e)))
$$;

-- ---------- what the app can call ----------
-- The very first person to open TIKIT. Everyone after that needs an invite link.
create or replace function public.tikit_start(p_key text, p_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if tikit.who(p_key) is not null then return jsonb_build_object('ok', true); end if;
  perform pg_advisory_xact_lock(74154);
  if exists (select 1 from tikit.users) then return jsonb_build_object('ok', false); end if;
  perform tikit.sign_up(p_id, p_key, p_name);
  return jsonb_build_object('ok', true);
end $$;

-- An invite link. With no name it says what the link is for; with one it joins.
create or replace function public.tikit_join(p_key text, p_id uuid, p_code text, p_name text default null, p_person uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  t tikit.tabs; pid uuid; r record;
begin
  select * into t from tikit.tabs where code = p_code and not gone;
  if t.id is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if p_name is null then
    return jsonb_build_object('ok', true, 'kind', t.kind, 'tab', t.id, 'name', t.name,
      'host', (select name from tikit.users where id = t.made_by), 'here', me is not null and tikit.me_in(me, t.members) is not null,
      'free', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name) from tikit.people p
                        where p.id = any (t.members) and p.user_id is null), '[]'));
  end if;
  perform pg_advisory_xact_lock(74154);
  if me is null then me := tikit.sign_up(p_id, p_key, p_name); end if;
  if tikit.me_in(me, t.members) is not null then return jsonb_build_object('ok', true, 'tab', t.id); end if;
  if p_person is not null then
    update tikit.people set user_id = me, name = (select name from tikit.users where id = me)
    where id = p_person and id = any (t.members) and user_id is null returning id into pid;
    if pid is null then return jsonb_build_object('ok', false, 'why', 'taken'); end if;
  elsif t.kind = 'trip' and cardinality(t.members) < 60 then
    pid := gen_random_uuid();
    insert into tikit.people (id, name, user_id, made_by) values (pid, (select name from tikit.users where id = me), me, me);
    update tikit.tabs set members = members || pid where id = t.id;
  else
    return jsonb_build_object('ok', false, 'why', 'taken');
  end if;
  for r in select id from tikit.tabs where pid = any (members) loop perform tikit.touch(r.id); end loop;
  if t.made_by <> me then perform tikit.tell(t.made_by, (select name from tikit.users where id = me) || ' joined TIKIT', '', 'tab-' || t.id); end if;
  return jsonb_build_object('ok', true, 'tab', t.id);
end $$;

-- Send what changed on this phone, get back what changed everywhere else.
create or replace function public.tikit_sync(p_key text, p_since bigint default 0, p_ops jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  op jsonb; n int := 0; bad jsonb := '[]';
begin
  if me is null then return jsonb_build_object('who', null); end if;
  if jsonb_array_length(p_ops) > 0 then
    -- One writer at a time keeps the change numbers in order.
    perform pg_advisory_xact_lock(74154);
    for op in select value from jsonb_array_elements(p_ops) loop
      begin
        perform tikit.apply(me, op);
      exception when others then
        bad := bad || jsonb_build_object('n', n, 'why', sqlerrm);
      end;
      n := n + 1;
    end loop;
  end if;
  perform tikit.accrue();
  return tikit.changes(me, p_since) || jsonb_build_object('bad', bad);
end $$;

-- Finds someone by their exact username. There's no list to look through.
create or replace function public.tikit_find(p_key text, p_handle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key);
begin
  if me is null then return null; end if;
  return (select jsonb_build_object('id', u.id, 'name', u.name, 'handle', u.handle, 'self', u.id = me, 'known', exists (
      select 1 from tikit.tabs t join tikit.people p on p.id = any (t.members) where p.user_id = u.id and not t.gone and t.id in (select tikit.my_tabs(me))))
    from tikit.users u where u.handle = lower(p_handle));
end $$;

-- Meeting in person: you scanned their code, or bumped phones. With p_go false it only says who it is.
-- They showed you the code themselves, so the tab starts for both of you straight away.
create or replace function public.tikit_meet(p_key text, p_code text, p_go boolean default false, p_id uuid default null, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  u tikit.users; t uuid; a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  select * into u from tikit.users where card = p_code or id = (select user_id from tikit.bumps where code::text = p_code and at > now() - interval '2 minutes');
  if u.id is null then return jsonb_build_object('ok', false); end if;
  if u.id = me then return jsonb_build_object('ok', false, 'self', true); end if;
  if p_go then perform pg_advisory_xact_lock(74154); end if;
  select s.id into t from tikit.tabs s where s.kind = 'pair' and not s.gone
    and tikit.me_in(me, s.members) is not null and tikit.me_in(u.id, s.members) is not null order by s.at limit 1;
  if p_go and t is null then
    if me is null then me := tikit.sign_up(p_id, p_key, p_name); end if;
    t := gen_random_uuid();
    insert into tikit.people (id, name, user_id, made_by) values (a, (select name from tikit.users where id = me), me, me), (b, u.name, u.id, me);
    insert into tikit.tabs (id, kind, members, made_by) values (t, 'pair', array[a, b], me);
    perform tikit.touch(t);
    perform tikit.tell(u.id, (select name from tikit.users where id = me) || ' started a tab with you', '', 'tab-' || t);
  end if;
  return jsonb_build_object('ok', true, 'name', u.name, 'handle', u.handle, 'tab', t);
end $$;

-- p_ago: how many thousandths of a second ago this phone felt the knock. Leave it out to look again.
create or replace function public.tikit_bump(p_key text, p_ago int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key); mine timestamptz;
begin
  if me is null then return '[]'; end if;
  if p_ago is not null then
    delete from tikit.bumps where user_id = me or at < now() - interval '5 minutes';
    insert into tikit.bumps (user_id, at) values (me, clock_timestamp() - make_interval(secs => least(greatest(p_ago, 0), 4000) / 1000.0));
  end if;
  select at into mine from tikit.bumps where user_id = me order by at desc limit 1;
  return coalesce((select jsonb_agg(jsonb_build_object('code', b.code, 'name', u.name, 'handle', u.handle) order by abs(extract(epoch from b.at - mine)))
    from tikit.bumps b join tikit.users u on u.id = b.user_id where b.user_id <> me and abs(extract(epoch from b.at - mine)) < 1.2), '[]');
end $$;

-- Someone's bank number, only for people who share a tab with them, and only when they go to pay.
create or replace function public.tikit_bank(p_key text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key);
begin
  if me is null or not exists (select 1 from tikit.tabs t join tikit.people p on p.id = any (t.members)
      where p.user_id = p_user and not t.gone and t.id in (select tikit.my_tabs(me))) then return null; end if;
  return (select jsonb_build_object('bank', bank, 'at', tikit.ms(bank_at)) from tikit.users where id = p_user and bank <> '');
end $$;

create or replace function public.tikit_photo(p_key text, p_entry uuid, p_data text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  e tikit.entries;
begin
  select n.* into e from tikit.entries n where n.id = p_entry and n.tab_id in (select tikit.my_tabs(me));
  if me is null or e.id is null then return null; end if;
  if p_data is null then return (select data from tikit.photos where entry_id = p_entry); end if;
  if p_data not like 'data:image/jpeg;base64,%' or length(p_data) > 900000 then raise exception 'That photo is too big'; end if;
  if e.made_by <> me and exists (select 1 from tikit.photos where entry_id = p_entry) then raise exception 'Only whoever added a tik can change it'; end if;
  insert into tikit.photos (entry_id, data) values (p_entry, p_data) on conflict (entry_id) do update set data = excluded.data;
  update tikit.entries set photo = true where id = p_entry;
  return 'saved';
end $$;

create or replace function public.tikit_phone(p_key text, p_sub jsonb, p_tz text default 'UTC', p_on boolean default true) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key);
begin
  if me is null or p_sub ->> 'endpoint' not like 'https://%' then return false; end if;
  if not p_on then delete from tikit.phones where endpoint = p_sub ->> 'endpoint' and user_id = me; return true; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then p_tz := 'UTC'; end if;
  insert into tikit.phones (endpoint, user_id, sub, tz) values (p_sub ->> 'endpoint', me, p_sub, p_tz)
  on conflict (endpoint) do update set user_id = me, sub = excluded.sub, tz = excluded.tz;
  return true;
end $$;

-- ---------- reminders ----------
-- The week starts as soon as someone owes, and starts again with each payment.
create or replace function tikit.owing() returns table (debtor uuid, creditor uuid, creditor_name text, cents bigint, since timestamptz)
language sql stable set search_path = '' as $$
  with d as (
    select e.id, e.at, e.kind, coalesce(f.user_id, f.id) as a, coalesce(g.user_id, g.id) as b, x.cents
    from tikit.entries e join tikit.tabs t on t.id = e.tab_id and not t.gone
    cross join lateral tikit.debts(e) x join tikit.people f on f.id = x.from_id join tikit.people g on g.id = x.to_id
  ), n as (
    select least(a, b) as lo, greatest(a, b) as hi, id, at, kind, sum(case when a < b then cents else -cents end)::bigint as c
    from d where a <> b group by 1, 2, 3, 4, 5
  ), r as (
    select *, sum(c) over w as run, row_number() over (partition by lo, hi order by at desc, id desc) as last
    from n window w as (partition by lo, hi order by at, id rows unbounded preceding)
  ), s as (
    select *, lag(run, 1, 0::numeric) over (partition by lo, hi order by at, id) as was from r
  ), z as (
    select lo, hi, run from s where last = 1 and run <> 0
  )
  select case when z.run > 0 then z.lo else z.hi end, case when z.run > 0 then z.hi else z.lo end,
    (select q.name from tikit.people q where coalesce(q.user_id, q.id) = case when z.run > 0 then z.hi else z.lo end limit 1),
    abs(z.run)::bigint,
    (select max(s.at) from s where s.lo = z.lo and s.hi = z.hi and sign(s.run) = sign(z.run)
       and (sign(s.was) <> sign(s.run) or (s.kind = 'pay' and sign(s.c) <> sign(s.run))))
  from z
$$;

-- Once after a week, once a day for the next week, then twice a day: 10 am, and 6 pm as well from day 15.
create or replace function tikit.remind(t_now timestamptz default now()) returns void language plpgsql set search_path = '' as $$
declare r record; h int; age interval; stamp text;
begin
  for r in select o.*, (select p.tz from tikit.phones p where p.user_id = o.debtor limit 1) as tz
           from tikit.owing() o where exists (select 1 from tikit.phones p where p.user_id = o.debtor) loop
    h := extract(hour from t_now at time zone r.tz);
    age := t_now - r.since;
    if (h = 10 and age >= interval '7 days') or (h = 18 and age >= interval '15 days') then
      stamp := r.debtor || ' ' || r.creditor || ' ' || to_char(t_now at time zone r.tz, 'YYYY-MM-DD HH24');
      perform tikit.tell(r.debtor, 'You owe ' || r.creditor_name || ' ' || tikit.money(r.cents),
        'It''s been ' || floor(extract(epoch from age) / 86400) || ' days. Settle up when you can.', 'friend-' || r.creditor, stamp);
    end if;
  end loop;
end $$;

-- ---------- only the "push" function can call these ----------
create or replace function public.tikit_outbox() returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  perform tikit.accrue();
  perform tikit.remind();
  with n as (update tikit.notes set sent_at = now() where sent_at is null returning *)
  select coalesce(jsonb_agg(jsonb_build_object('sub', p.sub, 'title', n.title, 'body', n.body, 'link', n.link) order by n.id), '[]') into out
  from n join tikit.phones p on p.user_id = n.user_id where n.made_at > now() - interval '1 day';
  delete from tikit.notes where made_at < now() - interval '40 days';
  return out;
end $$;

create or replace function public.tikit_drop_phone(p_endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from tikit.phones where endpoint = p_endpoint $$;

-- Keeps the keys that sign notifications, and sets the clock that sends reminders.
create or replace function public.tikit_vapid(p_new jsonb default null, p_url text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_new is not null then
    insert into tikit.settings values ('vapid', p_new) on conflict (name) do nothing;
  end if;
  if p_url like 'https://%' then
    begin
      execute format('select cron.schedule(%L, %L, %L)', 'tikit-push', '*/15 * * * *',
        format('select net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb)', p_url, '{"Content-Type":"application/json"}', '{}'));
    exception when others then
      insert into tikit.settings values ('clock_error', to_jsonb(sqlerrm)) on conflict (name) do update set value = excluded.value;
    end;
  end if;
  return (select value from tikit.settings where name = 'vapid');
end $$;

-- ---------- who can call what ----------
do $$
declare f text;
begin
  revoke all on schema tikit from public;
  revoke all on all functions in schema tikit from public;
  foreach f in array array['tikit_start(text,uuid,text)', 'tikit_join(text,uuid,text,text,uuid)', 'tikit_sync(text,bigint,jsonb)',
                           'tikit_find(text,text)', 'tikit_meet(text,text,boolean,uuid,text)', 'tikit_bump(text,integer)', 'tikit_bank(text,uuid)', 'tikit_photo(text,uuid,text)', 'tikit_phone(text,jsonb,text,boolean)'] loop
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
  foreach f in array array['tikit_outbox()', 'tikit_drop_phone(text)', 'tikit_vapid(jsonb,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

notify pgrst, 'reload schema';
