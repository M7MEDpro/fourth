-- Two bookings can never hold the same court at the same time. That is not
-- checked by the app or by a function: the exclusion constraint makes it
-- impossible, whoever is writing.
create extension if not exists btree_gist;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'New player' check (length(name) between 1 and 40),
  level numeric(3, 1) not null default 3.0 check (level between 1 and 7)
);

create table clubs (
  id text primary key,
  position int not null unique,
  name text not null,
  area text not null,
  courts text[] not null check (cardinality(courts) > 0),
  hour int not null check (hour > 0),
  peak int not null check (peak > 0),
  timezone text not null default 'Africa/Cairo',
  opens int not null default 8 * 60,
  closes int not null default 24 * 60
);

create table staff (
  club_id text not null references clubs on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (club_id, user_id)
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references clubs on delete cascade,
  court int not null check (court >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  owner_id uuid not null references profiles on delete cascade,
  open boolean not null default false,
  level_min numeric(3, 1) not null default 1,
  level_max numeric(3, 1) not null default 7,
  leaving_id uuid references profiles on delete set null,
  check (level_min <= level_max),
  check (ends_at - starts_at in (interval '60 minutes', interval '90 minutes', interval '120 minutes')),
  constraint court_taken exclude using gist (club_id with =, court with =, tstzrange(starts_at, ends_at) with &&)
);
create index on matches (starts_at) where open;

create table match_players (
  match_id uuid not null references matches on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid not null references profiles on delete cascade,
  primary key (match_id, player_id),
  constraint one_per_seat unique (match_id, seat) deferrable initially deferred
);
create index on match_players (player_id);

-- Everyone who signs up gets a profile.
create function new_player() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name) values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), 'New player'));
  return new;
end $$;
create trigger new_player after insert on auth.users for each row execute function new_player();

-- Who may see what ----------------------------------------------------------

create function plays_in(p_match uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from match_players where match_id = p_match and player_id = auth.uid()) $$;

create function works_at(p_club text) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from staff where club_id = p_club and user_id = auth.uid()) $$;

alter table profiles enable row level security;
alter table clubs enable row level security;
alter table staff enable row level security;
alter table matches enable row level security;
alter table match_players enable row level security;

create policy "players see players" on profiles for select to authenticated using (true);
create policy "name yourself" on profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "clubs are public" on clubs for select to authenticated using (true);
create policy "your own desk" on staff for select to authenticated using (user_id = (select auth.uid()));
create policy "open, yours, or your club's" on matches for select to authenticated
  using (open or leaving_id is not null or plays_in(id) or works_at(club_id));
create policy "players of matches you can see" on match_players for select to authenticated
  using (exists (select 1 from matches m where m.id = match_id));

revoke all on profiles, clubs, staff, matches, match_players from anon, authenticated;
grant select on profiles, clubs, staff, matches, match_players to authenticated;
-- The level is not yours to change; the club sets it.
grant update (name) on profiles to authenticated;

-- Strangers learn that a court is busy, not who is on it.
create function taken_times(p_from timestamptz, p_to timestamptz)
returns table (id uuid, club_id text, court int, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, club_id, court, starts_at, ends_at from matches
  where starts_at >= p_from and starts_at < least(p_to, p_from + interval '31 days')
$$;

-- Changing things -----------------------------------------------------------

create function check_hours(p_club text, p_court int, p_start timestamptz, p_end timestamptz) returns void
language plpgsql stable set search_path = public as $$
declare c clubs; a timestamp; b timestamp; v_from int; v_to int;
begin
  select * into c from clubs where clubs.id = p_club;
  if not found or p_court not between 0 and cardinality(c.courts) - 1 then raise exception 'unknown_court'; end if;
  a := p_start at time zone c.timezone;
  b := p_end at time zone c.timezone;
  v_from := extract(epoch from a - a::date)::int / 60;
  v_to := extract(epoch from b - a::date)::int / 60;
  if v_from < c.opens or v_to > c.closes or v_from % 30 <> 0 then raise exception 'club_closed'; end if;
  if p_start < now() then raise exception 'club_closed'; end if;
end $$;

create function book_match(
  p_club text, p_court int, p_start timestamptz, p_minutes int, p_open boolean, p_min numeric, p_max numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform check_hours(p_club, p_court, p_start, p_start + make_interval(mins => p_minutes));
  insert into matches (club_id, court, starts_at, ends_at, owner_id, open, level_min, level_max)
  values (p_club, p_court, p_start, p_start + make_interval(mins => p_minutes), auth.uid(), p_open, p_min, p_max)
  returning id into v_id;
  insert into match_players values (v_id, 0, auth.uid());
  return v_id;
end $$;

-- Two people pressing "Take the spot" at once: the row lock makes one of them
-- wait, and by the time they look, the seat is gone.
create function take_spot(p_match uuid) returns int
language plpgsql security definer set search_path = public as $$
declare m matches; v_level numeric; v_seat int;
begin
  select * into m from matches where id = p_match for update;
  if not found or not (m.open or m.leaving_id is not null) or m.starts_at < now() then raise exception 'not_open'; end if;
  if plays_in(p_match) then raise exception 'already_in'; end if;
  select level into v_level from profiles where id = auth.uid();
  if not found then raise exception 'not_signed_in'; end if;
  if v_level not between m.level_min and m.level_max then raise exception 'wrong_level'; end if;

  if m.open then
    select s into v_seat from generate_series(0, 3) s
    where not exists (select 1 from match_players where match_id = p_match and seat = s) order by s limit 1;
  end if;
  if v_seat is null and m.leaving_id is not null then
    delete from match_players where match_id = p_match and player_id = m.leaving_id returning seat into v_seat;
    update matches set leaving_id = null,
      owner_id = case when owner_id = m.leaving_id then auth.uid() else owner_id end
    where id = p_match;
  end if;
  if v_seat is null then raise exception 'match_full'; end if;

  insert into match_players values (p_match, v_seat, auth.uid());
  return v_seat;
end $$;

create function offer_spot(p_match uuid, p_offer boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not plays_in(p_match) then raise exception 'not_yours'; end if;
  -- One at a time; the first to ask goes first.
  update matches set leaving_id = case when p_offer then auth.uid() end
  where id = p_match and (leaving_id is null or leaving_id = auth.uid());
end $$;

create function mine_to_change(p_match uuid) returns matches
language plpgsql security definer set search_path = public as $$
declare m matches;
begin
  select * into m from matches where id = p_match for update;
  if not found or not (m.owner_id = auth.uid() or works_at(m.club_id)) then raise exception 'not_yours'; end if;
  return m;
end $$;

create function open_match(p_match uuid, p_open boolean, p_min numeric, p_max numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mine_to_change(p_match);
  update matches set open = p_open, level_min = p_min, level_max = p_max where id = p_match;
end $$;

create function move_match(p_match uuid, p_court int, p_start timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare m matches;
begin
  m := mine_to_change(p_match);
  perform check_hours(m.club_id, p_court, p_start, p_start + (m.ends_at - m.starts_at));
  update matches set court = p_court, starts_at = p_start, ends_at = p_start + (m.ends_at - m.starts_at) where id = p_match;
end $$;

create function arrange_seats(p_match uuid, p_seats uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mine_to_change(p_match);
  -- The same people, in different places. Nobody is added or dropped here.
  if cardinality(p_seats) <> 4 or (
    select array_agg(player_id order by player_id) from match_players where match_id = p_match
  ) is distinct from (
    select array_agg(s order by s) from unnest(p_seats) s where s is not null
  ) then raise exception 'not_the_same_players'; end if;
  update match_players p set seat = n.at - 1
  from unnest(p_seats) with ordinality as n(player, at)
  where p.match_id = p_match and p.player_id = n.player;
end $$;

create function cancel_match(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mine_to_change(p_match);
  delete from matches where id = p_match;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function plays_in, works_at, taken_times, book_match, take_spot, offer_spot, open_match, move_match,
  arrange_seats, cancel_match to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table matches, match_players;
  end if;
end $$;
