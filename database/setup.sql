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
  home_at timestamptz,                                                                 -- when they first opened it from their Home Screen
  tour_at timestamptz,                                                                 -- when they were offered a look around
  seen_at timestamptz,                                                                 -- when they last opened it, give or take an hour
  board boolean,                                                                       -- on the public leaderboard? Empty until they've been told about it
  stats jsonb,                                                                         -- how they rank there, worked out by their own phone. No amounts
  hidden boolean not null default false,                                               -- taken off it by an admin
  admin boolean not null default false,                                                -- can let anyone back in and clear out empty accounts. Set by hand, only here
  gone_at timestamptz,                                                                 -- deleted, but something they wrote is still on a friend's tab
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
  made_at timestamptz not null default now(),
  gone timestamptz,
  rev bigint not null default 0
);
create table if not exists tikit.photos (
  entry_id uuid primary key references tikit.entries(id) on delete cascade,
  data text not null,
  at timestamptz not null default now()
);
create table if not exists tikit.phones (
  endpoint text primary key,
  user_id uuid not null references tikit.users(id) on delete cascade,
  sub jsonb not null,
  tz text not null default 'UTC',
  at timestamptz not null default now()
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
-- "No thanks" to one of those, so the same person can't just ask again.
create table if not exists tikit.noes (
  by_user uuid not null references tikit.users(id) on delete cascade, -- who asked
  to_user uuid not null references tikit.users(id) on delete cascade, -- who said no
  at timestamptz not null default now(),
  primary key (by_user, to_user)
);
-- Phones that have just felt a knock. Two at the same moment are probably each other, but both have to say so.
create table if not exists tikit.bumps (
  code uuid primary key default gen_random_uuid(),
  user_id uuid not null references tikit.users(id) on delete cascade,
  at timestamptz not null,
  yes_to uuid
);
-- The other places someone is logged in, like Safari and the Home Screen. Each has a private key of its own.
create table if not exists tikit.keys (
  key_hash text primary key,
  user_id uuid not null references tikit.users(id) on delete cascade,
  let_by uuid references tikit.users(id) on delete set null, -- the friend who said it was them, if that's how they got in
  seen boolean not null default false,                       -- and whether they've since said "yes, that was me"
  at timestamptz not null default now()
);
-- Codes for logging in somewhere else. One at a time, each works once, for a quarter of an hour.
create table if not exists tikit.codes (
  user_id uuid primary key references tikit.users(id) on delete cascade,
  code_hash text not null unique,
  at timestamptz not null default now()
);
-- Someone logging in. They typed a username, or opened a link that's already been used, and say it's them. Their screen shows a
-- number, and whoever can vouch for them has to tap the same one: they do it themselves from anywhere they're still logged in,
-- or a friend on that tab does, or an admin.
create table if not exists tikit.knocks (
  key_hash text primary key,
  id uuid not null unique default gen_random_uuid(),
  tab_id uuid references tikit.tabs(id) on delete cascade,            -- the tab whose link they opened, if that's how they came
  user_id uuid not null references tikit.users(id) on delete cascade, -- who they say they are
  asks uuid references tikit.users(id) on delete cascade,             -- the friend on that tab who can say so
  num int,                                                            -- the number on their screen
  nums int[],                                                         -- that one and two wrong ones, to choose from
  at timestamptz not null default now(),
  said_no boolean not null default false
);
create table if not exists tikit.settings (name text primary key, value jsonb not null);
-- What people say to each other on a tab. Everyone on it can read it, and nobody else.
create table if not exists tikit.messages (
  id uuid primary key,
  tab_id uuid not null references tikit.tabs(id) on delete cascade,
  user_id uuid not null references tikit.users(id) on delete cascade,
  body text not null check (length(body) <= 1000),            -- empty once it's been deleted
  about uuid references tikit.entries(id) on delete set null, -- the tik it's about, if it's about one
  at timestamptz not null default clock_timestamp(),
  gone boolean not null default false,
  rev bigint not null default 0
);
create table if not exists tikit.reads (
  user_id uuid not null references tikit.users(id) on delete cascade,
  tab_id uuid not null references tikit.tabs(id) on delete cascade,
  from_at timestamptz,                                        -- when they joined. What was said before that isn't theirs to read
  read_at timestamptz,                                        -- how far they've read
  here_at timestamptz,                                        -- when their phone last said the chat was open, so it doesn't buzz as well
  muted boolean not null default false,
  primary key (user_id, tab_id)
);
-- A simple settle. "I owe Sam and Sam owes Max, so I'll pay Max." Nothing moves until all three have said yes.
create table if not exists tikit.simples (
  id uuid primary key,
  payer uuid not null references tikit.users(id) on delete cascade, -- owes the one in the middle, and will owe the payee instead
  mid uuid not null references tikit.users(id) on delete cascade,
  payee uuid not null references tikit.users(id) on delete cascade,
  by_user uuid not null references tikit.users(id) on delete cascade,
  cents bigint not null check (cents >= 0),                         -- how much moves, fixed when it's asked
  yes uuid[] not null,
  undo uuid references tikit.simples(id) on delete cascade,         -- taking an earlier one back, which everyone has to agree to as well
  at timestamptz not null default now(),
  over_at timestamptz,
  how text check (how in ('done', 'no', 'off', 'late')),            -- off: whoever asked took it back. late: the amounts changed first
  no_by uuid
);
-- "Can you put this on our tab?" It's only a question: nothing counts until whoever was asked has added it themselves.
create table if not exists tikit.requests (
  id uuid primary key,
  tab_id uuid not null references tikit.tabs(id) on delete cascade,
  by_user uuid not null references tikit.users(id) on delete cascade, -- who's asking
  to_user uuid not null references tikit.users(id) on delete cascade, -- who they're asking
  title text not null default '',
  cat text not null default 'misc',
  day date not null,
  cents bigint check (cents between 1 and 100000000),                 -- empty when only the other person knows
  way text check (way in ('in', 'out')),                              -- one-on-one only. in: they owe whoever's asking. out: the other way
  at timestamptz not null default now(),
  over_at timestamptz,
  how text check (how in ('done', 'no', 'off')),                      -- off: whoever asked took it back, or added it themselves
  entry_id uuid references tikit.entries(id) on delete set null
);
-- Someone who doesn't want to hear from someone else. The other person is never told.
create table if not exists tikit.blocks (
  by_user uuid not null references tikit.users(id) on delete cascade, -- who wants the quiet
  who uuid not null references tikit.users(id) on delete cascade,     -- who they've blocked
  at timestamptz not null default now(),
  primary key (by_user, who)
);
-- Databases made with an earlier copy of this file catch up here.
alter table tikit.users add column if not exists home_at timestamptz;
alter table tikit.users add column if not exists tour_at timestamptz;
alter table tikit.users add column if not exists seen_at timestamptz;
alter table tikit.users add column if not exists board boolean;
alter table tikit.users add column if not exists stats jsonb;
alter table tikit.users add column if not exists hidden boolean not null default false;
alter table tikit.users add column if not exists admin boolean not null default false;
alter table tikit.users add column if not exists gone_at timestamptz;
alter table tikit.knocks alter column tab_id drop not null;
alter table tikit.knocks alter column asks drop not null;
alter table tikit.knocks add column if not exists num int;
alter table tikit.knocks add column if not exists nums int[];
alter table tikit.entries add column if not exists made_at timestamptz not null default now();
alter table tikit.entries add column if not exists simple jsonb; -- on the three entries a simple settle makes: which one, and who's in it
alter table tikit.photos add column if not exists at timestamptz not null default now();
alter table tikit.phones add column if not exists at timestamptz not null default now();
alter table tikit.bumps add column if not exists yes_to uuid;
alter table tikit.reads add column if not exists hid uuid references tikit.users(id) on delete set null; -- they blocked this person, so they don't see the tab
alter table tikit.messages add column if not exists unheard uuid[] not null default '{}'; -- people who had blocked whoever sent it, so it never reaches them
drop function if exists public.tikit_start(text, uuid, text);
drop function if exists tikit.sign_up(uuid, text, text);
drop function if exists tikit.apply(uuid, jsonb);
do $$ begin -- these two changed shape
  if (select pg_get_function_result(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'tikit' and p.proname = 'apply') = 'void' then drop function tikit.apply(uuid, jsonb, text); end if;
end $$;
drop function if exists public.tikit_knock(text, text, uuid);

create index if not exists people_user on tikit.people (user_id);
create index if not exists tabs_members on tikit.tabs using gin (members);
create index if not exists entries_tab on tikit.entries (tab_id);
create index if not exists entries_by on tikit.entries (made_by);
create index if not exists people_by on tikit.people (made_by);
create index if not exists tabs_by on tikit.tabs (made_by);
create index if not exists keys_user on tikit.keys (user_id);
create index if not exists knocks_for on tikit.knocks (asks);
create index if not exists knocks_by on tikit.knocks (user_id);
create index if not exists entries_interest on tikit.entries (id) where interest is not null and gone is null;
create index if not exists notes_waiting on tikit.notes (id) where sent_at is null;
create index if not exists messages_tab on tikit.messages (tab_id, at);
create index if not exists messages_by on tikit.messages (user_id, at);
create index if not exists messages_rev on tikit.messages (rev); -- an open chat asks what's new every few seconds
create index if not exists entries_simple on tikit.entries ((simple ->> 'id')) where simple is not null;
create index if not exists simples_open on tikit.simples (at) where over_at is null;
create index if not exists requests_to on tikit.requests (to_user);
create index if not exists requests_by on tikit.requests (by_user);
create index if not exists blocks_who on tikit.blocks (who);

alter table tikit.users enable row level security;
alter table tikit.people enable row level security;
alter table tikit.tabs enable row level security;
alter table tikit.entries enable row level security;
alter table tikit.photos enable row level security;
alter table tikit.phones enable row level security;
alter table tikit.notes enable row level security;
alter table tikit.settings enable row level security;
alter table tikit.asks enable row level security;
alter table tikit.noes enable row level security;
alter table tikit.bumps enable row level security;
alter table tikit.keys enable row level security;
alter table tikit.codes enable row level security;
alter table tikit.knocks enable row level security;
alter table tikit.messages enable row level security;
alter table tikit.reads enable row level security;
alter table tikit.simples enable row level security;
alter table tikit.requests enable row level security;
alter table tikit.blocks enable row level security;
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
create or replace trigger messages_stamp before insert or update on tikit.messages for each row execute function tikit.stamp();

-- ---------- small helpers ----------
create or replace function tikit.hash(k text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(k, 'UTF8')), 'hex') $$;

create or replace function tikit.who(k text) returns uuid language sql stable set search_path = '' as
$$ select coalesce((select id from tikit.users where key_hash = tikit.hash(k)), (select user_id from tikit.keys where key_hash = tikit.hash(k))) where length(k) >= 20 $$;

create or replace function tikit.key_at(h text) returns timestamptz language sql stable set search_path = '' as
$$ select coalesce((select at from tikit.keys where key_hash = h), '-infinity') $$; -- when that login began. The first one is older than all the rest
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
-- The free database holds 500 MB. New accounts and photos stop before it's full, so everyone's tabs keep working.
create or replace function tikit.over(mb int) returns boolean language sql stable set search_path = '' as
$$ select pg_database_size(current_database()) > mb * 1048576::bigint $$;

create or replace function tikit.sign_up(me uuid, k text, n text, h text default null, an_hour int default 200) returns uuid language plpgsql set search_path = '' as $$
begin
  if length(k) not between 20 and 200 or tikit.clean(n, 40) = '' or me is null then raise exception 'Pick a name first'; end if;
  if (select count(*) from tikit.users where made_at > now() - interval '1 hour') >= an_hour then raise exception 'A lot of people are joining right now. Try again in an hour'; end if;
  if tikit.over(430) then raise exception 'TIKIT is full, so nobody new can join right now'; end if;
  insert into tikit.users (id, key_hash, name, handle) values (me, tikit.hash(k), tikit.clean(n, 40), coalesce(h, tikit.free_handle(n)));
  return me;
end $$;

-- Every tab someone is on, and the ones they see. They're the same, apart from tabs with people they've blocked.
create or replace function tikit.on_tabs(me uuid) returns setof uuid language sql stable set search_path = '' as $$
  select t.id from tikit.people p join tikit.tabs t on t.members @> array[p.id] where p.user_id = me
$$;
create or replace function tikit.my_tabs(me uuid) returns setof uuid language sql stable set search_path = '' as $$
  select o.id from tikit.on_tabs(me) o(id) where not exists (select 1 from tikit.reads d where d.user_id = me and d.tab_id = o.id and d.hid is not null)
$$;
create or replace function tikit.me_in(me uuid, m uuid[]) returns uuid language sql stable set search_path = '' as
$$ select id from tikit.people where user_id = me and id = any (m) limit 1 $$;

-- Has the first person blocked the second? And has either of them blocked the other?
create or replace function tikit.blocked(a uuid, b uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select 1 from tikit.blocks where by_user = a and who = b) $$;
create or replace function tikit.apart(a uuid, b uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select 1 from tikit.blocks where by_user = a and who = b or by_user = b and who = a) $$;
-- "You've blocked them", for when someone tries to share something with a person they don't want to hear from.
create or replace function tikit.not_blocked(me uuid, them uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if tikit.blocked(me, them) then raise exception 'You''ve blocked %. Unblock them in Settings first', (select name from tikit.users where id = them); end if;
end $$;
-- Someone has just put a tab in front of people. Anyone on it who's blocked them doesn't see it. "one" is for when only one person is new to it.
create or replace function tikit.keep_from(by_who uuid, tab uuid, one uuid default null) returns void language sql set search_path = '' as $$
  insert into tikit.reads (user_id, tab_id, hid)
  select p.user_id, t.id, by_who from tikit.tabs t join tikit.people p on p.id = any (t.members) join tikit.blocks b on b.by_user = p.user_id and b.who = by_who
  where t.id = tab and (one is null or p.user_id = one)
  on conflict (user_id, tab_id) do update set hid = excluded.hid
$$;

-- Adds a notification, unless they've blocked whoever it's about, or it's from a tab they don't see. "tikit.me" is whoever is making the change.
create or replace function tikit.tell(whom uuid, title text, body text, link text, once text default null) returns void
language sql set search_path = '' as $$
  insert into tikit.notes (user_id, title, body, link, once)
  select whom, left(title, 90), left(body, 180), link, once
  where not tikit.blocked(whom, nullif(current_setting('tikit.me', true), '')::uuid)
    and not exists (select 1 from tikit.reads d where d.user_id = whom and d.hid is not null and d.tab_id = case
      when link ~ '^(tab|chat)-[0-9a-f-]{36}$' then right(link, 36)::uuid
      when link ~ '^entry-[0-9a-f-]{36}$' then (select n.tab_id from tikit.entries n where n.id = right(link, 36)::uuid) end)
  on conflict (once) do nothing
$$;

-- Someone has just come onto a tab. They see everything on it, but not what was said in the chat before they were there.
create or replace function tikit.arrive(u uuid, tab uuid) returns void language sql set search_path = '' as $$
  insert into tikit.reads (user_id, tab_id, from_at) values (u, tab, clock_timestamp())
  on conflict (user_id, tab_id) do update set from_at = excluded.from_at, read_at = null, here_at = null
$$;
-- When someone new can see a tab, renumber everything in it so their phone fetches it all.
create or replace function tikit.touch(tab uuid) returns void language plpgsql set search_path = '' as $$
begin
  update tikit.tabs set gone = gone where id = tab;
  update tikit.entries set gone = gone where tab_id = tab;
  update tikit.people p set name = p.name from tikit.tabs t where t.id = tab and p.id = any (t.members);
end $$;

-- A place in a tab is a name. Sometimes there's an account behind it, sometimes nobody yet.
-- This makes an empty one with the same name.
create or replace function tikit.empty_place(person uuid, maker uuid, new_id uuid default gen_random_uuid()) returns uuid language sql set search_path = '' as $$
  insert into tikit.people (id, name, made_by) select new_id, name, maker from tikit.people where id = person returning id
$$;
-- Puts one place where another was, in one tab, along with everything on it. No amount changes.
create or replace function tikit.swap_place(tab uuid, was uuid, becomes uuid) returns void language plpgsql set search_path = '' as $$
declare a text := was::text; b text := becomes::text;
begin
  update tikit.tabs set members = array_replace(members, was, becomes) where id = tab;
  update tikit.entries set payer = case when payer = was then becomes else payer end, scan_by = case when scan_by = was then becomes else scan_by end,
    shares = replace(shares::text, a, b)::jsonb, moves = replace(moves::text, a, b)::jsonb, split = replace(split::text, a, b)::jsonb,
    interest = replace(interest::text, a, b)::jsonb, log = replace(log::text, a, b)::jsonb
  where tab_id = tab;
end $$;
-- Puts an account behind an empty place. It opens only tabs that whoever is giving it can see themselves, or only the
-- one tab. Anywhere else with that name in it stays closed.
create or replace function tikit.give(person uuid, target uuid, giver uuid, only_tab uuid default null) returns void language plpgsql set search_path = '' as $$
declare r record; opens uuid[]; fresh uuid; n text := (select name from tikit.users where id = target);
begin
  if not exists (select 1 from tikit.people where id = person and user_id is null) then raise exception 'That tab already belongs to someone'; end if;
  opens := array(select s.id from tikit.tabs s where person = any (s.members) and not s.gone and (only_tab is null or s.id = only_tab)
    and tikit.me_in(giver, s.members) is not null and tikit.me_in(target, s.members) is null);
  if cardinality(opens) = 0 then raise exception 'They''re already in that tab'; end if;
  delete from tikit.asks where person_id = person;
  if only_tab is not null and exists (select 1 from tikit.tabs s where person = any (s.members) and s.id <> only_tab) then
    fresh := gen_random_uuid();
    insert into tikit.people (id, name, user_id, made_by) values (fresh, n, target, target);
    perform tikit.swap_place(only_tab, person, fresh);
  else
    for r in select s.id, s.made_by from tikit.tabs s where person = any (s.members) and not s.id = any (opens) loop
      perform tikit.swap_place(r.id, person, tikit.empty_place(person, r.made_by));
    end loop;
    update tikit.people set user_id = target, name = n where id = person;
  end if;
  for r in select unnest(opens) as id loop perform tikit.arrive(target, r.id); perform tikit.keep_from(giver, r.id, target); perform tikit.touch(r.id); end loop;
end $$;

-- Opens up someone's place in every tab "me" started with them, so the invite links work again. Tabs other people
-- started aren't touched.
create or replace function tikit.free_places(me uuid, target uuid, new_id uuid default gen_random_uuid()) returns uuid language plpgsql set search_path = '' as $$
declare r record; place uuid;
begin
  for r in select s.id, tikit.me_in(target, s.members) as was from tikit.tabs s where s.made_by = me and not s.gone and tikit.me_in(target, s.members) is not null loop
    if place is null then place := tikit.empty_place(r.was, me, new_id); end if;
    perform tikit.swap_place(r.id, r.was, place);
  end loop;
  return place;
end $$;

-- Is "a" in every tab that "b" is in? Then nothing on b's account would be news to them.
create or replace function tikit.sees_all(a uuid, b uuid) returns boolean language sql stable set search_path = '' as $$
  select not exists (select 1 from tikit.tabs s where not s.gone and s.id in (select tikit.on_tabs(b)) and tikit.me_in(a, s.members) is null)
$$;
create or replace function tikit.is_admin(u uuid) returns boolean language sql stable set search_path = '' as
$$ select coalesce((select admin from tikit.users where id = u), false) $$;
-- The friend who can say "yes, that's really them" about someone in this tab. It's whoever started it, or on a one-on-one tab
-- the other person. They have to see everything on that account already. If TIKIT has no admin to turn to, whoever started
-- the tab can also open up just the tabs they started. Nobody vouches for an admin this way, or for someone who's blocked them.
create or replace function tikit.door(t tikit.tabs, u uuid) returns uuid language sql stable set search_path = '' as $$
  select d.friend from (select case when tikit.is_admin(u) then null
    when u <> t.made_by then case when tikit.sees_all(t.made_by, u) or not exists (select 1 from tikit.users where admin) then t.made_by end
    when t.kind = 'pair' then (select p.user_id from tikit.people p where p.id = any (t.members) and p.user_id <> u and tikit.sees_all(p.user_id, u) limit 1) end as friend) d
  where not tikit.apart(u, d.friend)
$$;
-- Can "me" answer this one?
create or replace function tikit.may_open(me uuid, n tikit.knocks) returns boolean language sql stable set search_path = '' as $$
  select n.user_id = me or tikit.is_admin(me) and not tikit.is_admin(n.user_id)
    or n.asks = me and exists (select 1 from tikit.tabs s where s.id = n.tab_id and not s.gone and tikit.me_in(n.user_id, s.members) is not null and tikit.door(s, n.user_id) = me)
$$;
-- Deletes an account with nothing on it. If something they wrote is still on a tab somewhere, that stays, with no name on it.
create or replace function tikit.remove_account(u uuid) returns void language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from tikit.tabs s where not s.gone and s.id in (select tikit.on_tabs(u))) then raise exception 'There are tabs on that account, so it can''t be deleted'; end if;
  begin
    delete from tikit.people p where (p.user_id = u or p.made_by = u) and not exists (select 1 from tikit.tabs s where s.members @> array[p.id]);
    delete from tikit.users where id = u;
  exception when foreign_key_violation then
    update tikit.people set user_id = null where user_id = u;
    delete from tikit.keys where user_id = u;
    delete from tikit.codes where user_id = u;
    delete from tikit.phones where user_id = u;
    delete from tikit.notes where user_id = u;
    delete from tikit.knocks where user_id = u;
    delete from tikit.asks where to_user = u or by_user = u;
    delete from tikit.messages where user_id = u;
    delete from tikit.reads where user_id = u;
    delete from tikit.simples where over_at is null and u in (payer, mid, payee);
    delete from tikit.requests where u in (by_user, to_user);
    delete from tikit.blocks where u in (by_user, who);
    update tikit.users set name = 'Deleted account', handle = 'gone_' || substr(md5(gen_random_uuid()::text), 1, 12), key_hash = tikit.hash(gen_random_uuid()::text || gen_random_uuid()::text),
      card = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20), bank = '', bank_at = null, home_at = null, board = false, stats = null, admin = false, gone_at = now() where id = u;
  end;
end $$;
-- For whoever runs TIKIT, from the SQL editor: a code that logs you in, if you ever lose every way into your own account.
--   select tikit.code_for('your_username');
create or replace function tikit.new_code(u uuid) returns text language plpgsql set search_path = '' as $$
declare h text := tikit.hash(gen_random_uuid()::text || gen_random_uuid()::text); c text := '';
begin
  if u is null then return null; end if;
  for i in 0..7 loop c := c || substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', ('x' || substr(h, i * 2 + 1, 2))::bit(8)::int % 32 + 1, 1); end loop;
  insert into tikit.codes (user_id, code_hash) values (u, tikit.hash(c)) on conflict (user_id) do update set code_hash = excluded.code_hash, at = now();
  return c;
end $$;
create or replace function tikit.code_for(h text) returns text language sql set search_path = '' as $$ select tikit.new_code((select id from tikit.users where handle = lower(h))) $$;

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

-- ---------- simple settle ----------
-- What a owes b over every tab they share, which is what the app shows them. Below zero, it's b who owes a.
create or replace function tikit.owes(a uuid, b uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(case when f.user_id = a then d.cents else -d.cents end), 0)::bigint
  from tikit.tabs t join tikit.entries e on e.tab_id = t.id cross join lateral tikit.debts(e) d
    join tikit.people f on f.id = d.from_id join tikit.people g on g.id = d.to_id
  where not t.gone and t.id in (select tikit.my_tabs(a)) and t.id in (select tikit.my_tabs(b))
    and (f.user_id = a and g.user_id = b or f.user_id = b and g.user_id = a)
$$;
-- The one-on-one tab two people share. If they have more than one, it's the first.
create or replace function tikit.pair_tab(a uuid, b uuid) returns uuid language sql stable set search_path = '' as $$
  select s.id from tikit.tabs s where s.kind = 'pair' and not s.gone and s.id in (select tikit.my_tabs(a)) and s.id in (select tikit.my_tabs(b)) order by s.at, s.id limit 1
$$;
-- Who can know about one so far. The one in the middle always can. If the payer asked, the payee only hears once the middle
-- has said yes, because until then it would be giving away what someone else owes.
create or replace function tikit.in_on(me uuid, z tikit.simples) returns boolean language sql immutable set search_path = '' as $$
  select me in (z.payer, z.mid, z.payee) and (z.undo is not null or me in (z.by_user, z.mid) or z.mid = any (z.yes))
$$;
-- One of the three entries: on the tab a and b share, a now owes b that much more.
create or replace function tikit.pass_on(z tikit.simples, a uuid, b uuid, on_day date) returns void language sql set search_path = '' as $$
  insert into tikit.entries (id, tab_id, kind, title, cat, day, cents, moves, simple, made_by, at)
  select gen_random_uuid(), t.id, 'swap', 'Simple settle', 'cash', on_day, z.cents,
    jsonb_build_array(jsonb_build_object('from', tikit.me_in(a, t.members), 'to', tikit.me_in(b, t.members), 'cents', z.cents)),
    jsonb_build_object('id', z.id, 'payer', z.payer, 'mid', z.mid, 'payee', z.payee), z.by_user, now()
  from tikit.tabs t where t.id = tikit.pair_tab(a, b)
$$;
-- "Will you say yes to this?"
create or replace function tikit.ask_simple(z tikit.simples, u uuid) returns void language plpgsql set search_path = '' as $$
declare
  a text := (select name from tikit.users where id = z.payer);
  b text := (select name from tikit.users where id = z.mid);
  c text := (select name from tikit.users where id = z.payee);
begin
  perform tikit.tell(u, (select name from tikit.users where id = z.by_user) || case when z.undo is null then ' wants a simple settle' else ' wants to undo a simple settle' end,
    case when z.undo is not null then 'It only happens if all three of you say yes'
      when u = z.payer then 'You''d pay ' || c || ' ' || tikit.money(z.cents) || ' instead of ' || b
      when u = z.payee then a || ' would pay you ' || tikit.money(z.cents) || ' instead of ' || b
      else a || ' would pay ' || c || ' instead of you' end || '. Open TIKIT to say yes or no', 'simple-' || z.id);
end $$;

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
declare r record; o record; e tikit.entries; lender uuid; ower uuid; owed bigint; c bigint; was text := coalesce(current_setting('tikit.me', true), '');
begin
  if not exists (select 1 from tikit.running v where tikit.due_at(v.since, v.every, v.done + 1) <= t_now) then return; end if;
  perform pg_advisory_xact_lock(74154);
  perform set_config('tikit.me', '', true); -- this isn't the doing of whoever's phone set it off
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
  perform set_config('tikit.me', was, true);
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
-- Makes one change. If it can't, it raises an error, which undoes it. The answer is something to tell them about a change that did happen.
create or replace function tikit.apply(me uuid, op jsonb, k text) returns text language plpgsql set search_path = '' as $$
declare
  t tikit.tabs; e tikit.entries; old tikit.entries; x jsonb; ids uuid[]; pid uuid; target uuid; r record; mine text; what text; terms jsonb; rate numeric; door tikit.knocks; since timestamptz;
  z tikit.simples; na text; nb text; nc text; owed bigint; owing bigint; on_day date; q tikit.requests;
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

  when 'homed' then
    update tikit.users set home_at = coalesce(home_at, now()) where id = me;

  when 'ask' then
    pid := (op ->> 'person')::uuid;
    target := (op ->> 'uid')::uuid;
    if not exists (select 1 from tikit.people where id = pid and user_id is null) or target = me
      or not exists (select 1 from tikit.users where id = target) then raise exception 'That person can''t be asked'; end if;
    perform tikit.not_blocked(me, target);
    if exists (select 1 from tikit.asks where person_id = pid and by_user <> me) then raise exception 'Someone else has already invited them'; end if;
    if not exists (select 1 from tikit.tabs s where pid = any (s.members) and not s.gone and tikit.me_in(me, s.members) is not null and tikit.me_in(target, s.members) is null)
    then raise exception 'They''re already in that tab'; end if;
    if exists (select 1 from tikit.noes n where n.by_user = me and n.to_user = target and n.at > now() - interval '30 days')
    then raise exception 'They said no thanks last time. Send them the invite link instead'; end if;
    if (select count(*) from tikit.asks where by_user = me and person_id <> pid) >= 20
      or (select count(*) from tikit.asks where by_user = me and to_user = target and person_id <> pid) >= 3
    then raise exception 'You''re still waiting on a few answers. Try again once you have them'; end if;
    insert into tikit.asks (person_id, to_user, by_user) values (pid, target, me)
    on conflict (person_id) do update set to_user = excluded.to_user, at = now();
    -- One notification a day at most, however many times someone asks.
    perform tikit.tell(target, (select name from tikit.users where id = me) || ' wants to share a tab with you', 'Accept it in TIKIT', 'home',
      'ask ' || me || ' ' || target || ' ' || current_date);

  when 'yes', 'no' then
    pid := (op ->> 'person')::uuid;
    if not exists (select 1 from tikit.asks a where a.person_id = pid and (a.to_user = me or (a.by_user = me and op ->> 't' = 'no')))
    then raise exception 'That''s already been answered'; end if;
    select by_user into target from tikit.asks where person_id = pid;
    if op ->> 't' = 'yes' and not exists (select 1 from tikit.tabs s where pid = any (s.members) and not s.gone and tikit.me_in(target, s.members) is not null) then
      delete from tikit.asks where person_id = pid; -- the tab has gone since they asked
    elsif op ->> 't' = 'yes' then
      perform tikit.give(pid, me, target);
      perform tikit.tell(target, (select name from tikit.users where id = me) || ' accepted your tab', '', 'friend-' || me);
    else
      delete from tikit.asks where person_id = pid;
      if target <> me then insert into tikit.noes (by_user, to_user) values (target, me) on conflict (by_user, to_user) do update set at = now(); end if;
    end if;

  when 'person' then
    if not exists (select 1 from tikit.people where id = (op ->> 'id')::uuid) and (select count(*) from tikit.people where made_by = me) >= 1000
    then raise exception 'That''s as many names as one account can add'; end if;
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
    if (select count(distinct coalesce(p.user_id, p.id)) from tikit.people p where p.id = any (ids)) <> cardinality(ids) then raise exception 'Someone is in that tab twice'; end if;
    if (select count(*) from tikit.tabs where made_by = me) >= 500 then raise exception 'That''s as many tabs as one account can start'; end if;
    perform tikit.not_blocked(me, user_id) from tikit.people where id = any (ids) and user_id <> me;
    insert into tikit.tabs (id, kind, name, members, made_by)
    values ((op ->> 'id')::uuid, op ->> 'kind', tikit.clean(op ->> 'name', 60), ids, me) on conflict (id) do nothing;
    if found then perform tikit.keep_from(me, (op ->> 'id')::uuid); end if;
    perform tikit.touch((op ->> 'id')::uuid);

  when 'rename', 'add', 'drop' then
    select * into t from tikit.tabs where id = (op ->> 'id')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    if op ->> 't' = 'rename' then
      update tikit.tabs set name = tikit.clean(op ->> 'name', 60) where id = t.id;
    elsif op ->> 't' = 'drop' then
      if t.made_by <> me then raise exception 'Only whoever made this can remove it'; end if;
      update tikit.tabs set gone = true where id = t.id;
      delete from tikit.messages where tab_id = t.id;
      delete from tikit.requests where tab_id = t.id;
      delete from tikit.asks a where a.person_id = any (t.members) and not exists (select 1 from tikit.tabs s where a.person_id = any (s.members) and not s.gone);
    else
      pid := (op ->> 'person')::uuid;
      if t.kind <> 'trip' or cardinality(t.members) >= 60 then raise exception 'That person can''t be added'; end if;
      if not exists (select 1 from tikit.people p where p.id = pid and (p.made_by = me or exists (
          select 1 from tikit.tabs s where s.id in (select tikit.my_tabs(me)) and pid = any (s.members))))
      then raise exception 'You can only add people you know'; end if;
      if not pid = any (t.members) then
        select user_id into target from tikit.people where id = pid;
        if tikit.me_in(target, t.members) is not null then raise exception 'They''re already in that tab'; end if;
        perform tikit.not_blocked(me, target);
        update tikit.tabs set members = members || pid where id = t.id;
        if target is not null then perform tikit.arrive(target, t.id); perform tikit.keep_from(me, t.id, target); end if;
        perform tikit.touch(t.id);
      end if;
    end if;

  when 'leave' then
    -- Someone else's tab that you don't want to be in. Your name stays on their side, with nobody behind it.
    select * into t from tikit.tabs where id = (op ->> 'id')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    if t.made_by = me then raise exception 'You started this tab, so remove it instead'; end if;
    pid := tikit.me_in(me, t.members);
    perform tikit.swap_place(t.id, pid, tikit.empty_place(pid, t.made_by));
    perform tikit.tell(t.made_by, (select name from tikit.users where id = me) || ' left ' || case when t.kind = 'trip' then t.name else 'your tab' end, 'Your side of it stays the same', 'tab-' || t.id);

  when 'entry' then
    x := op -> 'e';
    if length(x::text) > 60000 then raise exception 'That tik is too long to save'; end if;
    select * into t from tikit.tabs where id = (x ->> 'tab')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    perform tikit.check_entry(t, x);
    select * into old from tikit.entries where id = (x ->> 'id')::uuid;
    if old.id is null then
      if (select count(*) from tikit.entries where made_by = me and made_at > now() - interval '1 day') >= 1000 then raise exception 'That''s a lot of tiks for one day. Try again tomorrow'; end if;
      if op ->> 'request' is not null then -- the answer to a request, or whoever asked adding it after all
        select * into q from tikit.requests n where n.id = (op ->> 'request')::uuid and n.tab_id = t.id and n.over_at is null and me in (n.by_user, n.to_user);
        if q.id is null then raise exception 'That request has been sorted out already'; end if;
      end if;
      insert into tikit.entries (id, tab_id, kind, title, cat, day, cents, payer, shares, moves, split, scan_by, photo, made_by, at)
      values ((x ->> 'id')::uuid, t.id, x ->> 'kind', tikit.clean(x ->> 'title', 80), tikit.clean(x ->> 'cat', 40), (x ->> 'day')::date,
        (x ->> 'cents')::bigint, (x ->> 'payer')::uuid, coalesce(x -> 'shares', '{}'), nullif(x -> 'moves', 'null'), nullif(x -> 'split', 'null'),
        (x ->> 'scanBy')::uuid, coalesce((x ->> 'photo')::boolean, false), me,
        least(now(), to_timestamp((x ->> 'at')::bigint / 1000.0)))
      returning * into e;
      if q.id is not null then update tikit.requests set over_at = now(), how = case when me = to_user then 'done' else 'off' end, entry_id = e.id where id = q.id; end if;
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
        log = (case when jsonb_array_length(log) >= 60 then log - 0 else log end) || jsonb_build_object('at', tikit.ms(now()), 'by', me, 'was', jsonb_build_object(
          'title', old.title, 'cat', old.cat, 'day', old.day, 'cents', old.cents, 'payer', old.payer, 'shares', old.shares,
          'scanBy', old.scan_by, 'dispute', old.dispute))
      where id = old.id returning * into e;
      if (old.title, old.cents, old.payer, old.shares, old.scan_by, old.dispute) is distinct from (e.title, e.cents, e.payer, e.shares, e.scan_by, e.dispute)
      then perform tikit.tell_entry(me, t, e, false); end if;
    end if;

  when 'scan', 'dispute', 'clear', 'delete' then
    select n.* into e from tikit.entries n where n.id = (op ->> 'id')::uuid and n.tab_id in (select tikit.my_tabs(me)) and n.gone is null;
    if e.id is null then raise exception 'That tik has been deleted'; end if;
    if e.simple is not null then raise exception 'All three of you agreed to that, so one person can''t change it'; end if;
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
      if e.dispute is not null then return null; end if;
      update tikit.entries set dispute = jsonb_build_object('by', me, 'note', tikit.clean(op ->> 'note', 200), 'at', tikit.ms(now()))
      where id = e.id;
      if e.made_by <> me then
        perform tikit.tell(e.made_by, (select name from tikit.users where id = me) || ' disputed ' || coalesce(nullif(e.title, ''), 'your tik'),
          coalesce(nullif(tikit.clean(op ->> 'note', 200), ''), 'It''s paused until you two sort it out'), 'entry-' || e.id);
      end if;
    else
      if e.dispute is null then return null; end if;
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
    select n.* into e from tikit.entries n where n.id = (op ->> 'id')::uuid and n.tab_id in (select tikit.my_tabs(me));
    if e.id is null or e.simple is not null then raise exception 'That tik isn''t there any more'; end if;
    if e.made_by <> me then raise exception 'Only whoever added a tik can bring it back'; end if;
    if e.gone is not null then
      update tikit.entries set gone = null where id = e.id;
      for r in select p.user_id from tikit.people p join tikit.tabs s on p.id = any (s.members) where s.id = e.tab_id and p.user_id is not null and p.user_id <> me loop
        perform tikit.tell(r.user_id, (select name from tikit.users where id = me) || ' brought back ' || coalesce(nullif(e.title, ''), 'a tik'), 'It counts again', 'entry-' || e.id);
      end loop;
    end if;

  when 'link' then
    -- Open a tab for a friend you already share another one with.
    pid := (op ->> 'person')::uuid;
    target := (op ->> 'uid')::uuid;
    if target = me or not exists (select 1 from tikit.people p join tikit.tabs s on p.id = any (s.members)
        where p.user_id = target and not s.gone and s.id in (select tikit.my_tabs(me))) then raise exception 'You can only link friends you share a tab with'; end if;
    perform tikit.not_blocked(me, target);
    perform tikit.give(pid, target, me);
    perform tikit.tell(target, (select name from tikit.users where id = me) || ' shared your tab', 'Open TIKIT to see it', 'friend-' || me);

  when 'unlink' then
    -- A friend has a new phone.
    select user_id into target from tikit.people where id = (op ->> 'person')::uuid;
    if target is null or target = me or tikit.free_places(me, target, coalesce((op ->> 'as')::uuid, gen_random_uuid())) is null
    then raise exception 'You can''t do that for this person'; end if;

  when 'let-in', 'keep-out' then
    -- An answer to someone logging in.
    select n.* into door from tikit.knocks n where n.id = (op ->> 'id')::uuid and not n.said_no and n.at > now() - interval '1 day' and tikit.may_open(me, n);
    if door.id is null then raise exception 'That''s already been answered'; end if;
    -- Copies of TIKIT from before there were numbers can still say yes to a friend on their own tab.
    if op ->> 'num' is null and op ->> 't' = 'let-in' and door.num is not null and door.asks is distinct from me then raise exception 'Close TIKIT and open it again first, to get the latest version'; end if;
    if op ->> 't' = 'keep-out' or (op ->> 'num')::int <> door.num then
      update tikit.knocks set said_no = true where id = door.id;
      if op ->> 't' = 'let-in' then return 'That''s not the number on their screen, so they weren''t let in'; end if;
    else
      delete from tikit.knocks where id = door.id;
      if door.user_id = me or tikit.is_admin(me) or tikit.sees_all(me, door.user_id) then
        -- They get the same account back. If someone else said yes, anywhere it's still logged in gets asked "was that you?",
        -- because that someone could have been letting themselves in.
        insert into tikit.keys (key_hash, user_id, let_by) values (door.key_hash, door.user_id, nullif(me, door.user_id)) on conflict do nothing;
        if me <> door.user_id then
          perform set_config('tikit.me', '', true); -- it's about their account, so they hear it even from someone they've blocked
          perform tikit.tell(door.user_id, (select name from tikit.users where id = me) || ' let you in on another phone or browser', 'Not you? Open TIKIT to log them out', 'home');
          perform set_config('tikit.me', me::text, true);
        end if;
      else
        -- They have tabs you can't see, so those stay shut. Only the ones you started open up again.
        perform tikit.free_places(me, door.user_id);
      end if;
    end if;

  when 'was-me' then
    update tikit.keys set seen = true where user_id = me and let_by is not null and at > tikit.key_at(k);
  when 'not-me' then
    -- Whoever that was goes, along with anyone they let in after. Nobody can do this to a login older than their own.
    select min(at) into since from tikit.keys where user_id = me and let_by is not null and not seen and at > tikit.key_at(k);
    delete from tikit.keys where user_id = me and at >= since;
    delete from tikit.phones where user_id = me and at >= since;
    delete from tikit.codes where user_id = me;

  when 'toured' then -- they've been offered a look around, and told about the public leaderboard
    update tikit.users set tour_at = coalesce(tour_at, now()), board = coalesce(board, (op ->> 'board')::boolean) where id = me;
  when 'board' then
    update tikit.users set board = (op ->> 'on')::boolean, stats = case when (op ->> 'on')::boolean then stats end where id = me;
  when 'stats' then
    -- How they rank, from their own phone. It can't claim more tiks than they really share with other people.
    select count(*) into rate from tikit.entries n where n.gone is null and n.kind in ('owe', 'split') and n.tab_id in (select tikit.my_tabs(me))
      and exists (select 1 from tikit.tabs s join tikit.people p on p.id = any (s.members) where s.id = n.tab_id and not s.gone and p.user_id <> me);
    update tikit.users set stats = case when rate > 0 then jsonb_build_object('tiks', least(greatest((op ->> 'tiks')::int, 0), rate), 'gave', least(greatest((op ->> 'gave')::int, 0), rate * 59),
      'wait', case when op ->> 'wait' is not null then greatest((op ->> 'wait')::bigint, 0) end, 'disputes', least(greatest((op ->> 'disputes')::int, 0), rate)) end where id = me and board;

  when 'msg' then
    select * into t from tikit.tabs where id = (op ->> 'tab')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    what := left(trim(both E' \n\t' from regexp_replace(coalesce(op ->> 'body', ''), '[\u0001-\u0008\u000b-\u001f\u007f]+', ' ', 'g')), 1000); -- new lines are fine
    if what = '' then raise exception 'There''s nothing in that message'; end if;
    if not exists (select 1 from tikit.people p where p.id = any (t.members) and p.user_id <> me) then raise exception 'Nobody else is on this tab yet'; end if;
    if (select count(*) from tikit.messages where user_id = me and at > now() - interval '1 minute') >= 60
      or (select count(*) from tikit.messages where user_id = me and at > now() - interval '1 day') >= 3000 then raise exception 'That''s a lot of messages. Give it a minute'; end if;
    if tikit.over(430) then raise exception 'TIKIT is full, so messages can''t be sent right now'; end if;
    -- A tik can only be mentioned to people who can see it.
    select n.id into pid from tikit.entries n join tikit.tabs s on s.id = n.tab_id where n.id = nullif(op ->> 'about', '')::uuid
      and not exists (select 1 from tikit.people p where p.id = any (t.members) and p.user_id is not null and tikit.me_in(p.user_id, s.members) is null);
    insert into tikit.messages (id, tab_id, user_id, body, about, unheard) values ((op ->> 'id')::uuid, t.id, me, what, pid,
      array(select d.user_id from tikit.reads d where d.tab_id = t.id and d.hid is not null)) on conflict (id) do nothing;
    if not found then return null; end if; -- it already got here
    delete from tikit.messages where tab_id = t.id and at < (select n.at from tikit.messages n where n.tab_id = t.id order by n.at desc offset 1000 limit 1);
    insert into tikit.reads (user_id, tab_id, read_at) values (me, t.id, clock_timestamp()) on conflict (user_id, tab_id) do update set read_at = excluded.read_at;
    select name into mine from tikit.users where id = me;
    if pid is not null then select 'About ' || coalesce(nullif(n.title, ''), 'a tik') || ': ' || what into what from tikit.entries n where n.id = pid; end if;
    for r in select p.user_id from tikit.people p where p.id = any (t.members) and p.user_id is not null and p.user_id <> me and not exists (
        select 1 from tikit.reads d where d.user_id = p.user_id and d.tab_id = t.id and (d.muted or d.here_at > now() - interval '15 seconds')) loop
      perform tikit.tell(r.user_id, mine || case when t.kind = 'trip' then ' in ' || t.name else '' end, what, 'chat-' || t.id);
    end loop;
  when 'unmsg' then
    delete from tikit.notes n using tikit.messages m where m.id = (op ->> 'id')::uuid and m.user_id = me and n.sent_at is null and n.link = 'chat-' || m.tab_id and n.body = left(m.body, 180);
    update tikit.messages set gone = true, body = '', about = null where id = (op ->> 'id')::uuid and user_id = me and not gone;
  when 'read' then -- how far they've got, and whether they're looking at it right now
    insert into tikit.reads (user_id, tab_id, read_at, here_at)
    select me, s.id, least(to_timestamp((op ->> 'at')::double precision / 1000), now()), case when (op ->> 'here')::boolean then now() end
    from tikit.tabs s where s.id = (op ->> 'tab')::uuid and s.id in (select tikit.my_tabs(me))
    on conflict (user_id, tab_id) do update set read_at = greatest(reads.read_at, excluded.read_at), here_at = case when op ? 'here' then excluded.here_at else reads.here_at end;
  when 'mute' then
    insert into tikit.reads (user_id, tab_id, muted)
    select me, s.id, (op ->> 'on')::boolean from tikit.tabs s where s.id = (op ->> 'tab')::uuid and s.id in (select tikit.my_tabs(me))
    on conflict (user_id, tab_id) do update set muted = excluded.muted;

  when 'request' then -- "can you put this on our tab?"
    select * into t from tikit.tabs where id = (op ->> 'tab')::uuid and id in (select tikit.my_tabs(me)) and not gone;
    if t.id is null then raise exception 'That tab has been removed'; end if;
    target := (op ->> 'to')::uuid;
    if target = me or tikit.me_in(target, t.members) is null then raise exception 'They aren''t on that tab any more'; end if;
    perform tikit.not_blocked(me, target);
    what := tikit.clean(op ->> 'title', 80);
    owed := nullif((op ->> 'cents')::bigint, 0);
    if owed not between 1 and 100000000 then raise exception 'That amount won''t work'; end if;
    if owed is null and what = '' then raise exception 'Say what it''s for first'; end if;
    if t.kind = 'pair' and coalesce(op ->> 'way', '') not in ('in', 'out') then raise exception 'Pick who owes it first'; end if;
    if (select count(*) from tikit.requests where by_user = me and at > now() - interval '1 day') >= 100
      or (select count(*) from tikit.requests where by_user = me and to_user = target and over_at is null and at > now() - interval '14 days') >= 20
    then raise exception 'That''s a lot of requests. Wait for a few answers first'; end if;
    insert into tikit.requests (id, tab_id, by_user, to_user, title, cat, day, cents, way)
    values ((op ->> 'id')::uuid, t.id, me, target, what, coalesce(nullif(tikit.clean(op ->> 'cat', 40), ''), 'misc'), (op ->> 'day')::date, owed, case when t.kind = 'pair' then op ->> 'way' end) on conflict (id) do nothing;
    if not found then return null; end if; -- it already got here
    select name into mine from tikit.users where id = me;
    what := coalesce(nullif(what, ''), 'A tik');
    perform tikit.tell(target, mine || ' requested a tik' || case when t.kind = 'trip' then ' in ' || t.name else '' end,
      what || case when t.kind = 'trip' then case when owed is null then '. Can you add it?' else ', ' || tikit.money(owed) || '. Can you add it?' end
        when owed is null then '. How much was it?' when op ->> 'way' = 'in' then ': you''d owe ' || tikit.money(owed) else ': you''d be owed ' || tikit.money(owed) end, 'request-' || (op ->> 'id'));

  when 'request-no' then -- no thanks, or whoever asked taking it back
    update tikit.requests set over_at = now(), how = case when me = by_user then 'off' else 'no' end
    where id = (op ->> 'id')::uuid and over_at is null and me in (by_user, to_user) returning * into q;
    if q.id is null then return null; end if; -- somebody got there first
    if q.how = 'no' then
      perform tikit.tell(q.by_user, (select name from tikit.users where id = me) || ' said no to your request',
        coalesce(nullif(q.title, ''), 'A tik') || case when q.cents is null then '' else ', ' || tikit.money(q.cents) end, 'tab-' || q.tab_id);
    else
      delete from tikit.notes where user_id = q.to_user and link = 'request-' || q.id and sent_at is null;
    end if;

  when 'block' then
    target := (op ->> 'uid')::uuid;
    if target = me or not exists (select 1 from tikit.users where id = target) then raise exception 'That person can''t be blocked'; end if;
    if (op ->> 'on')::boolean then
      insert into tikit.blocks (by_user, who) values (me, target) on conflict do nothing;
      -- Tabs that are just the two of them go out of sight. Groups stay, because other people are in those.
      insert into tikit.reads (user_id, tab_id, hid) select me, s.id, target from tikit.tabs s where s.kind = 'pair' and s.id in (select tikit.on_tabs(me)) and tikit.me_in(target, s.members) is not null
      on conflict (user_id, tab_id) do update set hid = excluded.hid;
      delete from tikit.asks where by_user = me and to_user = target;
      update tikit.requests set over_at = now(), how = 'off' where over_at is null and by_user = me and to_user = target;
      update tikit.simples set over_at = now(), how = 'off' where over_at is null and me in (payer, mid, payee) and target in (payer, mid, payee);
    else
      delete from tikit.blocks where by_user = me and who = target;
      for r in update tikit.reads set hid = null where user_id = me and hid = target returning tab_id loop
        perform tikit.touch(r.tab_id); -- their phone took it all off, so send it again
        update tikit.messages set gone = gone where tab_id = r.tab_id;
      end loop;
    end if;

  when 'simple' then
    if (select count(*) from tikit.simples where by_user = me and at > now() - interval '1 day') >= 30 then raise exception 'That''s a lot of asking for one day. Try again tomorrow'; end if;
    if op ->> 'undo' is not null then
      select * into z from tikit.simples n where n.id = (op ->> 'undo')::uuid and n.how = 'done' and n.undo is null and me in (n.payer, n.mid, n.payee);
      if z.id is null or not exists (select 1 from tikit.entries n where n.simple ->> 'id' = z.id::text and n.gone is null) then raise exception 'That''s been undone already'; end if;
      z.undo := z.id;
    else
      perform tikit.accrue();
      z.payer := (op ->> 'payer')::uuid; z.mid := (op ->> 'mid')::uuid; z.payee := (op ->> 'payee')::uuid;
      if me not in (z.payer, z.mid) or tikit.pair_tab(z.payer, z.mid) is null or tikit.pair_tab(z.mid, z.payee) is null or tikit.pair_tab(z.payer, z.payee) is null
        or z.payer = z.mid or z.mid = z.payee or z.payer = z.payee then raise exception 'All three of you need a one-on-one tab with each other first'; end if;
      owed := tikit.owes(z.payer, z.mid);
      owing := tikit.owes(z.mid, z.payee);
      if owed <= 0 then raise exception '%', case when me = z.payer then 'You don''t owe ' || (select name from tikit.users where id = z.mid) || ' anything'
        else (select name from tikit.users where id = z.payer) || ' doesn''t owe you anything' end; end if;
      -- Whoever's paying can't see what the one in the middle owes, so if it's nothing, only the one in the middle finds out.
      z.cents := least(owed, greatest(owing, 0));
      if me = z.mid then
        if owing <= 0 then raise exception 'You don''t owe % anything', (select name from tikit.users where id = z.payee); end if;
        if (op ->> 'cents')::bigint is distinct from z.cents then raise exception 'Those amounts have changed. Have another look'; end if;
      end if;
    end if;
    if exists (select 1 from tikit.simples n where n.over_at is null and n.at > now() - interval '14 days' and (n.payer, n.mid, n.payee) = (z.payer, z.mid, z.payee) and n.undo is not distinct from z.undo)
    then raise exception 'That''s been asked already'; end if;
    insert into tikit.simples (id, payer, mid, payee, by_user, cents, yes, undo) values ((op ->> 'id')::uuid, z.payer, z.mid, z.payee, me, z.cents, array[me], z.undo) returning * into z;
    for r in select u from unnest(array[z.payer, z.mid, z.payee]) u where u <> me and tikit.in_on(u, z) loop perform tikit.ask_simple(z, r.u); end loop;

  when 'simple-yes', 'simple-no' then
    select * into z from tikit.simples n where n.id = (op ->> 'id')::uuid and n.over_at is null and n.at > now() - interval '14 days' and tikit.in_on(me, n);
    if z.id is null then raise exception 'That''s already been sorted out'; end if;
    select name into mine from tikit.users where id = me;
    if op ->> 't' = 'simple-no' then
      update tikit.simples set over_at = now(), how = case when me = z.by_user then 'off' else 'no' end, no_by = me where id = z.id;
      if me <> z.by_user then
        for r in select u from unnest(z.yes) u where u <> me loop perform tikit.tell(r.u, mine || ' said no to the simple settle', 'Nothing has changed on your tabs', 'home'); end loop;
      end if;
      return null;
    end if;
    if me = any (z.yes) then return null; end if;
    -- A yes is to the amount that was on the screen.
    if z.undo is null and (z.cents <= 0 or (op ->> 'cents')::bigint is distinct from z.cents) then raise exception 'Those amounts have changed. Have another look'; end if;
    update tikit.simples set yes = yes || me where id = z.id returning * into z;
    select name into na from tikit.users where id = z.payer;
    select name into nb from tikit.users where id = z.mid;
    select name into nc from tikit.users where id = z.payee;
    if cardinality(z.yes) < 3 then
      if me = z.mid and z.by_user = z.payer and z.undo is null then perform tikit.ask_simple(z, z.payee); end if; -- now they can know
      select u into target from unnest(array[z.payer, z.mid, z.payee]) u where u <> all (z.yes);
      perform tikit.tell(z.by_user, mine || ' said yes to the simple settle', 'Now it''s up to ' || (select name from tikit.users where id = target), 'simple-' || z.id);
      return null;
    end if;
    -- That's everyone.
    if z.undo is not null then
      update tikit.entries set gone = now() where simple ->> 'id' = z.undo::text and gone is null;
      update tikit.simples set over_at = now(), how = 'done' where id = z.id;
      for r in select u from unnest(z.yes) u where u <> me loop perform tikit.tell(r.u, 'The simple settle has been undone', 'Your tabs are back to how they were', 'home'); end loop;
      return null;
    end if;
    perform tikit.accrue();
    if tikit.owes(z.payer, z.mid) < z.cents or tikit.owes(z.mid, z.payee) < z.cents or tikit.pair_tab(z.payer, z.payee) is null then
      update tikit.simples set over_at = now(), how = 'late' where id = z.id;
      for r in select u from unnest(z.yes) u where u <> me loop perform tikit.tell(r.u, 'The simple settle didn''t go through', 'Something on the tabs changed first, so nothing was moved', 'home'); end loop;
      return 'Something on the tabs changed after that was asked, so nothing was moved. Ask again to use the new amounts';
    end if;
    on_day := (op ->> 'day')::date;
    if on_day is null or abs(on_day - current_date) > 1 then on_day := current_date; end if; -- the date on their phone, unless that's way off
    perform tikit.pass_on(z, z.mid, z.payer, on_day);   -- clears what the payer owes the one in the middle
    perform tikit.pass_on(z, z.payee, z.mid, on_day);   -- and what they owe the payee
    perform tikit.pass_on(z, z.payer, z.payee, on_day); -- and the payer owes the payee instead
    update tikit.simples set over_at = now(), how = 'done' where id = z.id;
    what := tikit.money(z.cents);
    if me <> z.payer then perform tikit.tell(z.payer, 'Everyone said yes to the simple settle', 'You owe ' || nc || ' that ' || what || ' now, instead of ' || nb, 'friend-' || z.payee); end if;
    if me <> z.mid then perform tikit.tell(z.mid, 'Everyone said yes to the simple settle', na || ' is paying ' || nc || ' the ' || what || ', so it''s off both your tabs', 'home'); end if;
    if me <> z.payee then perform tikit.tell(z.payee, 'Everyone said yes to the simple settle', na || ' owes you that ' || what || ' now, instead of ' || nb, 'friend-' || z.payer); end if;

  when 'hide', 'remove' then
    if not tikit.is_admin(me) then raise exception 'Only an admin can do that'; end if;
    target := (op ->> 'uid')::uuid;
    if not exists (select 1 from tikit.users where id = target and gone_at is null) then raise exception 'That account has already gone'; end if;
    if op ->> 't' = 'hide' then update tikit.users set hidden = (op ->> 'on')::boolean where id = target;
    elsif target = me or tikit.is_admin(target) then raise exception 'An admin''s account can''t be deleted here';
    else perform tikit.remove_account(target); end if;
  else
    raise exception 'Unknown change';
  end case;
  return null;
end $$;

-- ---------- everything a phone hasn't seen yet ----------
create or replace function tikit.changes(me uuid, since bigint) returns jsonb language sql stable set search_path = '' as $$
  with t as (select s.* from tikit.tabs s where s.id in (select tikit.my_tabs(me))),
  p as (select q.* from tikit.people q where q.rev > since and (q.made_by = me or q.user_id = me or exists (select 1 from t where q.id = any (t.members)))),
  e as (select n.* from tikit.entries n where n.rev > since and n.tab_id in (select id from t where not gone)),
  m as (select n.* from tikit.messages n where n.rev > since and n.tab_id in (select id from t where not gone) and not me = any (n.unheard)
    and n.at > coalesce((select d.from_at from tikit.reads d where d.user_id = me and d.tab_id = n.tab_id), '-infinity')),
  pals as (select distinct q.user_id as u from t join tikit.people q on q.id = any (t.members) where t.kind = 'pair' and not t.gone and q.user_id <> me and not tikit.blocked(q.user_id, me))
  select jsonb_build_object(
    'who', me,
    'name', (select name from tikit.users where id = me),
    'bank', (select bank from tikit.users where id = me),
    'handle', (select handle from tikit.users where id = me),
    'card', (select card from tikit.users where id = me),
    'homed', (select home_at is not null from tikit.users where id = me),
    'toured', (select tour_at is not null from tikit.users where id = me),
    'board', (select board from tikit.users where id = me),
    'hidden', (select hidden from tikit.users where id = me),
    'admin', tikit.is_admin(me),
    'keeper', (select name from tikit.users where admin order by made_at limit 1), -- who looks after TIKIT, and can help
    'mine', coalesce((select jsonb_agg(id) from t), '[]'), -- a tab that isn't in here any more comes off the phone
    'asks', coalesce((select jsonb_agg(jsonb_build_object('person', a.person_id, 'uid', u.id, 'name', u.name, 'handle', u.handle,
        'group', (select s.name from tikit.tabs s where a.person_id = any (s.members) and s.kind = 'trip' and not s.gone limit 1)) order by a.at)
      from tikit.asks a join tikit.users u on u.id = a.by_user where a.to_user = me and not tikit.blocked(me, a.by_user)), '[]'),
    'asked', coalesce((select jsonb_agg(person_id) from tikit.asks where by_user = me), '[]'),
    'knocks', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'tab', n.tab_id, 'uid', n.user_id, 'name', u.name, 'handle', u.handle, 'self', n.user_id = me, 'nums', to_jsonb(n.nums)) order by n.at)
      from tikit.knocks n join tikit.users u on u.id = n.user_id where not n.said_no and n.at > now() - interval '1 day' and tikit.may_open(me, n)), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'uid', user_id, 'by', made_by,
      'handle', (select u.handle from tikit.users u where u.id = p.user_id))) from p), '[]'),
    'tabs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name, 'members', to_jsonb(members), 'code', code,
      'by', made_by, 'at', tikit.ms(at), 'gone', gone)) from t where rev > since), '[]'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'tab', tab_id, 'kind', kind, 'title', title, 'cat', cat, 'day', day,
      'cents', cents, 'payer', payer, 'shares', shares, 'moves', moves, 'split', split, 'scanBy', scan_by, 'interest', interest, 'of', "of", 'photo', photo, 'dispute', dispute,
      'log', log, 'by', made_by, 'at', tikit.ms(at), 'gone', case when gone is null then null else tikit.ms(gone) end) || case when simple is null then '{}'::jsonb else jsonb_build_object('simple', simple) end) from e), '[]'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tab', m.tab_id, 'by', m.user_id, 'name', u.name, 'body', m.body, 'about', m.about, 'gone', m.gone,
      'at', round(extract(epoch from m.at) * 1000, 3)) order by m.at) from m join tikit.users u on u.id = m.user_id), '[]'),
    'reads', coalesce((select jsonb_object_agg(d.tab_id, round(extract(epoch from d.read_at) * 1000, 3)) from tikit.reads d where d.user_id = me and d.read_at is not null and d.tab_id in (select id from t)), '{}'),
    'muted', coalesce((select jsonb_agg(d.tab_id) from tikit.reads d where d.user_id = me and d.muted and d.tab_id in (select id from t)), '[]'),
    -- Which of your friends have a tab with each other, so the app knows who a simple settle could work for. Never what's on it.
    'pals', coalesce((select jsonb_agg(distinct jsonb_build_array(a.user_id, b.user_id)) from pals join tikit.people a on a.user_id = pals.u join tikit.tabs s on s.members @> array[a.id] and s.kind = 'pair' and not s.gone
      join tikit.people b on b.id = any (s.members) and b.user_id > a.user_id and b.user_id in (select u from pals) and not tikit.apart(a.user_id, b.user_id)), '[]'),
    'simples', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'payer', z.payer, 'mid', z.mid, 'payee', z.payee, 'by', z.by_user, 'yes', to_jsonb(z.yes), 'undo', z.undo, 'how', z.how, 'no', z.no_by, 'at', tikit.ms(z.at),
        -- The payer doesn't get an amount until the one in the middle has said yes, because it can give away what they owe.
        'cents', case when z.undo is not null or me <> z.payer or z.mid = any (z.yes) then z.cents end) order by z.at)
      from tikit.simples z where tikit.in_on(me, z) and (z.over_at is null and z.at > now() - interval '14 days' or z.how in ('no', 'late', 'done') and z.over_at > now() - interval '3 days' and me = any (z.yes) and z.no_by is distinct from me and (z.how <> 'done' or z.yes[3] <> me))), '[]'), -- how it went, unless they saw it happen
    -- Requests waiting for an answer, from either side. Whoever asked also sees a no, for a few days.
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'tab', q.tab_id, 'by', q.by_user, 'to', q.to_user, 'title', q.title, 'cat', q.cat, 'day', q.day, 'cents', q.cents, 'way', q.way,
        'how', q.how, 'at', tikit.ms(q.at)) order by q.at)
      from tikit.requests q join t on t.id = q.tab_id and not t.gone where me in (q.by_user, q.to_user) and (q.over_at is null and q.at > now() - interval '14 days' or q.how = 'no' and q.by_user = me and q.over_at > now() - interval '3 days')
        and tikit.me_in(q.by_user, t.members) is not null and tikit.me_in(q.to_user, t.members) is not null and not tikit.blocked(me, q.by_user)), '[]'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('uid', u.id, 'name', u.name, 'handle', u.handle, 'at', tikit.ms(b.at)) order by b.at desc) from tikit.blocks b join tikit.users u on u.id = b.who where b.by_user = me), '[]'),
    'cursor', greatest(since, (select max(rev) from p), (select max(rev) from t), (select max(rev) from e), (select max(rev) from m)))
$$;

-- ---------- what the app can call ----------
-- Anyone can make an account. It starts empty, and only ever sees tabs its owner starts or is let into.
create or replace function public.tikit_start(p_key text, p_id uuid, p_name text, p_handle text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text := nullif(lower(trim(p_handle)), '');
begin
  if tikit.who(p_key) is not null then return jsonb_build_object('ok', true); end if;
  if h !~ '^[a-z0-9_.]{3,20}$' then raise exception 'Usernames are 3 to 20 letters, numbers, dots or underscores'; end if;
  perform pg_advisory_xact_lock(74154);
  if exists (select 1 from tikit.users where handle = h) then return jsonb_build_object('ok', false, 'why', 'taken', 'free', tikit.free_handle(h)); end if;
  perform tikit.sign_up(p_id, p_key, p_name, h, 60);
  return jsonb_build_object('ok', true);
end $$;

-- An invite link. With no name it says what the link is for; with one it joins.
create or replace function public.tikit_join(p_key text, p_id uuid, p_code text, p_name text default null, p_person uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  t tikit.tabs; pid uuid;
begin
  perform set_config('tikit.me', coalesce(me::text, ''), true);
  select * into t from tikit.tabs where code = p_code and not gone;
  if t.id is null or t.kind = 'pair' and tikit.blocked(t.made_by, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if t.kind = 'pair' then perform tikit.not_blocked(me, t.made_by); end if;
  if p_name is null then
    return jsonb_build_object('ok', true, 'kind', t.kind, 'tab', t.id, 'name', t.name,
      'host', (select name from tikit.users where id = t.made_by), 'here', me is not null and tikit.me_in(me, t.members) is not null,
      'free', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name) from tikit.people p
                        where p.id = any (t.members) and p.user_id is null), '[]'),
      'taken', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.user_id = t.made_by, p.name) from tikit.people p
                        where p.id = any (t.members) and p.user_id is not null), '[]'));
  end if;
  perform pg_advisory_xact_lock(74154);
  if me is null then me := tikit.sign_up(p_id, p_key, p_name); end if;
  if tikit.me_in(me, t.members) is not null then
    update tikit.reads set hid = null where user_id = me and tab_id = t.id and hid is not null; -- someone they'd blocked put them in this group, and now they've come in themselves
    if found then perform tikit.touch(t.id); end if;
    return jsonb_build_object('ok', true, 'tab', t.id);
  end if;
  if p_person is not null then
    if not exists (select 1 from tikit.people where id = p_person and id = any (t.members) and user_id is null) then return jsonb_build_object('ok', false, 'why', 'taken'); end if;
    -- A one-on-one link opens what its owner keeps under that name. A group link opens that group and nothing else,
    -- because it goes to everyone in it.
    perform tikit.give(p_person, me, t.made_by, case when t.kind = 'trip' then t.id end);
  elsif t.kind = 'trip' and cardinality(t.members) < 60 then
    pid := gen_random_uuid();
    insert into tikit.people (id, name, user_id, made_by) values (pid, (select name from tikit.users where id = me), me, me);
    update tikit.tabs set members = members || pid where id = t.id;
  else
    return jsonb_build_object('ok', false, 'why', 'taken');
  end if;
  if pid is not null then perform tikit.arrive(me, t.id); perform tikit.touch(t.id); end if;
  if t.made_by <> me then perform tikit.tell(t.made_by, (select name from tikit.users where id = me) || ' joined ' || case when t.kind = 'trip' then t.name else 'your tab' end, '', 'tab-' || t.id); end if;
  return jsonb_build_object('ok', true, 'tab', t.id);
end $$;

-- Send what changed on this phone, get back what changed everywhere else.
create or replace function public.tikit_sync(p_key text, p_since bigint default 0, p_ops jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  op jsonb; n int := 0; bad jsonb := '[]'; told text;
begin
  if me is null then return jsonb_build_object('who', null); end if;
  perform set_config('tikit.me', me::text, true); -- so nobody hears from someone they've blocked
  if jsonb_array_length(p_ops) > 200 or length(p_ops::text) > 3000000 then raise exception 'Too many changes at once'; end if;
  if jsonb_array_length(p_ops) > 0 then
    -- One writer at a time keeps the change numbers in order.
    perform pg_advisory_xact_lock(74154);
    for op in select value from jsonb_array_elements(p_ops) loop
      begin
        told := tikit.apply(me, op, tikit.hash(p_key));
        if told is not null then bad := bad || jsonb_build_object('n', n, 'why', told); end if;
      exception when others then
        bad := bad || jsonb_build_object('n', n, 'why', sqlerrm);
      end;
      n := n + 1;
    end loop;
  end if;
  perform tikit.accrue();
  update tikit.users set seen_at = now() where id = me and (seen_at is null or seen_at < now() - interval '1 hour'); -- last, so it never waits for the writer in front
  return tikit.changes(me, p_since) || jsonb_build_object('bad', bad,
    'lets', coalesce((select jsonb_agg(jsonb_build_object('by', u.name, 'at', tikit.ms(n.at)) order by n.at) from tikit.keys n join tikit.users u on u.id = n.let_by
      where n.user_id = me and not n.seen and n.at > tikit.key_at(tikit.hash(p_key))), '[]')); -- logins a friend said yes to since this one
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

-- Logging in: "I'm @alex", or "that's me" on a link that's been used. The answer has a number to show. The phone calls this
-- again every few seconds until someone who can vouch for them has tapped the same number. p_key is a new key, made for this.
create or replace function public.tikit_knock(p_key text, p_code text default null, p_person uuid default null, p_handle text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key); t tikit.tabs; u tikit.users; n tikit.knocks; asks uuid; r record; x int; y int; z int;
begin
  if me is not null then return (select jsonb_build_object('ok', true, 'in', true, 'id', id, 'name', name, 'handle', handle) from tikit.users where id = me); end if;
  if length(p_key) not between 20 and 200 then return jsonb_build_object('ok', false); end if;
  if p_code is null then
    select * into u from tikit.users where handle = regexp_replace(lower(coalesce(p_handle, '')), '[^a-z0-9_.]', '', 'g') and gone_at is null;
    if u.id is null then return jsonb_build_object('ok', false, 'why', 'nobody'); end if;
  else
    select * into t from tikit.tabs where code = p_code and not gone;
    if t.id is null then return jsonb_build_object('ok', false); end if;
    select q.* into u from tikit.users q join tikit.people p on p.user_id = q.id where p.id = p_person and p.id = any (t.members);
    if u.id is null then return jsonb_build_object('ok', true, 'open', true); end if; -- the place has been opened up, so the link works
    asks := tikit.door(t, u.id);
  end if;
  select * into n from tikit.knocks where key_hash = tikit.hash(p_key);
  if n.id is null then
    delete from tikit.knocks where at < now() - interval '1 day';
    if (select count(*) from tikit.knocks where at > now() - interval '1 hour') >= 200 then raise exception 'A lot of people are logging in right now. Try again in a few minutes'; end if;
    update tikit.knocks set said_no = true where user_id = u.id; -- only the latest one counts
    if p_handle is not null then -- copies of TIKIT from before there were numbers don't send this
      x := 10 + floor(random() * 90)::int;
      loop y := 10 + floor(random() * 90)::int; exit when y <> x; end loop;
      loop z := 10 + floor(random() * 90)::int; exit when z <> x and z <> y; end loop;
    end if;
    insert into tikit.knocks (key_hash, tab_id, user_id, asks, num, nums) values (tikit.hash(p_key), t.id, u.id, asks, x, case when x is not null then array(select v from unnest(array[x, y, z]) v order by random()) end) returning * into n;
    -- One notification an hour at most for each person, however many times someone asks.
    perform tikit.tell(u.id, 'Is that you logging in?', 'Open TIKIT and tap the number on the other screen', 'home', 'knock ' || u.id || ' ' || u.id || ' ' || to_char(now(), 'YYYY-MM-DD HH24'));
    for r in select v.id from tikit.users v where v.id = asks or asks is null and v.admin and not u.admin loop
      perform tikit.tell(r.id, u.name || ' is logging in', 'Open TIKIT to let them in', 'home', 'knock ' || u.id || ' ' || r.id || ' ' || to_char(now(), 'YYYY-MM-DD HH24'));
    end loop;
  end if;
  return jsonb_build_object('ok', true, 'no', n.said_no, 'num', n.num, 'name', u.name, 'handle', u.handle, 'admin', u.admin,
    'host', (select name from tikit.users where id = n.asks), 'keeper', (select name from tikit.users where admin and not u.admin order by made_at limit 1));
end $$;

-- They changed their mind, or got in some other way, so nobody needs to answer that any more.
create or replace function public.tikit_unknock(p_key text) returns void language sql security definer set search_path = '' as
$$ update tikit.knocks set said_no = true where key_hash = tikit.hash(p_key) $$;

-- A code for logging in somewhere else, shown on a phone that's already logged in.
create or replace function public.tikit_code(p_key text) returns text language sql security definer set search_path = '' as $$ select tikit.new_code(tikit.who(p_key)) $$;
-- Typing that code in on the new one. p_key is a new key, made for this.
create or replace function public.tikit_signin(p_key text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if length(p_key) not between 20 and 200 or tikit.who(p_key) is not null then return jsonb_build_object('ok', false); end if;
  delete from tikit.codes where code_hash = tikit.hash(upper(regexp_replace(p_code, '[^0-9A-Za-z]', '', 'g'))) and at > now() - interval '15 minutes' returning user_id into u;
  if u is null or (select count(*) from tikit.keys where user_id = u) >= 50 then return jsonb_build_object('ok', false); end if;
  insert into tikit.keys (key_hash, user_id) values (tikit.hash(p_key), u);
  return (select jsonb_build_object('ok', true, 'id', id, 'name', name, 'handle', handle) from tikit.users where id = u);
end $$;

-- The public leaderboard: who's on it, by username, and how they rank. Nobody's on it until they've been told, and anyone can come off.
create or replace function public.tikit_board(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select tikit.who(p_key) as id),
  p as (select u.id, u.handle, (u.stats ->> 'tiks')::int as tiks, (u.stats ->> 'gave')::int as gave, (u.stats ->> 'wait')::bigint as wait, (u.stats ->> 'disputes')::int as disputes
    from tikit.users u where u.board and not u.hidden and u.stats is not null and u.gone_at is null),
  r as (
    select 'least' as b, id, handle, tiks::bigint as v, row_number() over (order by tiks, gave desc, handle) as n from p where tiks + gave >= 3
    union all select 'fastest', id, handle, wait, row_number() over (order by wait, handle) from p where wait is not null
    union all select 'generous', id, handle, gave, row_number() over (order by gave desc, handle) from p where gave > 0
    union all select 'disputes', id, handle, disputes, row_number() over (order by disputes desc, handle) from p where disputes > 0)
  select case when me.id is not null then coalesce((select jsonb_object_agg(b, list) from (
    select b, jsonb_agg(jsonb_build_object('n', n, 'handle', handle, 'v', v, 'me', r.id = me.id) order by n) as list from r where n <= 10 or r.id = me.id group by b) q), '{}') end from me
$$;
-- For admins: who has an account, and whether it's being used. Nothing about what's on anyone's tabs.
create or replace function public.tikit_people(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when tikit.is_admin(tikit.who(p_key)) then coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'handle', u.handle, 'made', tikit.ms(u.made_at), 'seen', tikit.ms(u.seen_at),
    'home', u.home_at is not null, 'tabs', (select count(*) from tikit.tabs s where not s.gone and s.id in (select tikit.on_tabs(u.id))), 'board', u.board and not u.hidden, 'hidden', u.hidden, 'admin', u.admin) order by u.made_at desc)
    from tikit.users u where u.gone_at is null), '[]') end
$$;

-- Meeting in person: you scanned their code, or bumped phones. With p_go false it only says who it is.
-- Showing someone your code is a yes already, so the tab starts for both of you straight away.
-- A bump only says who was moving at that moment, so there it takes a yes on both phones.
create or replace function public.tikit_meet(p_key text, p_code text, p_go boolean default false, p_id uuid default null, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := tikit.who(p_key);
  u tikit.users; knock uuid; t uuid; a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  select * into u from tikit.users where card = p_code;
  if u.id is null then
    select code into knock from tikit.bumps where code::text = p_code and at > now() - interval '2 minutes';
    select * into u from tikit.users where id = (select user_id from tikit.bumps where code = knock);
  end if;
  if u.id is null then return jsonb_build_object('ok', false); end if;
  if u.id = me then return jsonb_build_object('ok', false, 'self', true); end if;
  if tikit.blocked(me, u.id) then return jsonb_build_object('ok', false, 'blocked', true, 'name', u.name); end if;
  perform set_config('tikit.me', coalesce(me::text, ''), true);
  if p_go then perform pg_advisory_xact_lock(74154); end if;
  select s.id into t from tikit.tabs s where s.kind = 'pair' and not s.gone
    and tikit.me_in(me, s.members) is not null and tikit.me_in(u.id, s.members) is not null order by s.at limit 1;
  if p_go and t is null then
    if knock is not null then
      update tikit.bumps set yes_to = u.id where user_id = me and at > now() - interval '2 minutes';
      if not found then return jsonb_build_object('ok', false); end if;
      if not exists (select 1 from tikit.bumps where code = knock and yes_to = me) then
        return jsonb_build_object('ok', true, 'name', u.name, 'handle', u.handle, 'tab', null, 'wait', true);
      end if;
    end if;
    if me is null then me := tikit.sign_up(p_id, p_key, p_name); end if;
    t := gen_random_uuid();
    insert into tikit.people (id, name, user_id, made_by) values (a, (select name from tikit.users where id = me), me, me), (b, u.name, u.id, me);
    insert into tikit.tabs (id, kind, members, made_by) values (t, 'pair', array[a, b], me);
    perform tikit.keep_from(me, t);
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
    from tikit.bumps b join tikit.users u on u.id = b.user_id where b.user_id <> me and not tikit.apart(me, b.user_id) and abs(extract(epoch from b.at - mine)) < 1.2), '[]');
end $$;

-- Someone's bank number, only for people who share a tab with them, and only when they go to pay.
create or replace function public.tikit_bank(p_key text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key);
begin
  if me is null or not exists (select 1 from tikit.tabs t join tikit.people p on p.id = any (t.members)
      where p.user_id = p_user and not t.gone and t.id in (select tikit.my_tabs(me))) or tikit.blocked(p_user, me) then return null; end if;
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
  if tikit.over(380) or (select count(*) from tikit.photos f join tikit.entries n on n.id = f.entry_id where n.made_by = e.made_by and f.at > now() - interval '1 day') >= 80
  then raise exception 'There''s no room for more photos right now'; end if;
  insert into tikit.photos (entry_id, data) values (p_entry, p_data) on conflict (entry_id) do update set data = excluded.data;
  update tikit.entries set photo = true where id = p_entry;
  return 'saved';
end $$;

create or replace function public.tikit_phone(p_key text, p_sub jsonb, p_tz text default 'UTC', p_on boolean default true) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := tikit.who(p_key);
begin
  if me is null then return false; end if;
  if not p_on then delete from tikit.phones where endpoint = p_sub ->> 'endpoint' and user_id = me; return true; end if;
  -- Only the services that phones and browsers really use, so TIKIT can't be made to send things to anyone else.
  if length(p_sub::text) > 4000 or coalesce(p_sub ->> 'endpoint', '') !~
    '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|google\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' then return false; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then p_tz := 'UTC'; end if;
  insert into tikit.phones (endpoint, user_id, sub, tz) values (p_sub ->> 'endpoint', me, p_sub, p_tz)
  on conflict (endpoint) do update set user_id = me, sub = excluded.sub, tz = excluded.tz, at = now();
  delete from tikit.phones where user_id = me and endpoint not in (select endpoint from tikit.phones where user_id = me order by at desc limit 8);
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
    where not exists (select 1 from tikit.reads h where h.tab_id = t.id and h.hid is not null and h.user_id in (f.user_id, g.user_id))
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
           from tikit.owing() o where exists (select 1 from tikit.phones p where p.user_id = o.debtor) and not tikit.apart(o.debtor, o.creditor) loop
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
  delete from tikit.notes where made_at < now() - interval '40 days' or link like 'chat-%' and sent_at is not null; -- no second copy of what people say
  delete from tikit.simples where at < now() - interval '40 days' and how is distinct from 'done';
  delete from tikit.requests where at < now() - interval '40 days';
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
  foreach f in array array['tikit_start(text,uuid,text,text)', 'tikit_join(text,uuid,text,text,uuid)', 'tikit_sync(text,bigint,jsonb)',
                           'tikit_find(text,text)', 'tikit_meet(text,text,boolean,uuid,text)', 'tikit_bump(text,integer)', 'tikit_bank(text,uuid)', 'tikit_photo(text,uuid,text)', 'tikit_phone(text,jsonb,text,boolean)',
                           'tikit_knock(text,text,uuid,text)', 'tikit_unknock(text)', 'tikit_code(text)', 'tikit_signin(text,text)', 'tikit_board(text)', 'tikit_people(text)'] loop
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
  foreach f in array array['tikit_outbox()', 'tikit_drop_phone(text)', 'tikit_vapid(jsonb,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

notify pgrst, 'reload schema';
