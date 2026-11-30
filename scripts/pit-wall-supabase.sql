-- Proof of concept only: all rows are public and client-submitted, not verified.
create table if not exists public.pit_wall_results (
  result_id uuid primary key,
  schema_version integer not null check (schema_version = 1),
  player_id uuid not null,
  player_name text not null check (char_length(player_name) between 1 and 40),
  nationality text not null check (nationality ~ '^[A-Z]{2}$'),
  track text not null check (char_length(track) between 1 and 100),
  session_type text not null check (session_type in ('Sprint Qualifying', 'Sprint Race', 'Qualifying', 'Grand Prix')),
  weather_seed bigint not null check (weather_seed between 0 and 4294967295),
  generator_version integer not null check (generator_version > 0),
  balance_version integer not null check (balance_version > 0),
  track_pack_version integer not null check (track_pack_version > 0),
  standard_balance boolean not null,
  driver text not null check (char_length(driver) between 1 and 100),
  team text not null check (char_length(team) between 1 and 100),
  starting_tyre text check (char_length(starting_tyre) between 1 and 40),
  starting_fuel double precision check (starting_fuel between 0.1 and 100),
  pit_stops integer check (pit_stops >= 0),
  fastest_lap_ms bigint check (fastest_lap_ms > 0),
  weekend_best_lap_ms bigint check (weekend_best_lap_ms > 0),
  race_time_ms bigint check (race_time_ms > 0),
  finishing_position integer check (finishing_position > 0),
  championship_position integer check (championship_position > 0),
  retired boolean not null,
  completed_at timestamptz not null,
  submitted_at timestamptz not null default now(),
  check ((starting_tyre is null) = (starting_fuel is null))
);

alter table public.pit_wall_results enable row level security;
grant select, insert on public.pit_wall_results to anon, authenticated;
create policy "Public result read" on public.pit_wall_results for select to anon, authenticated using (true);
create policy "Public result submission" on public.pit_wall_results for insert to anon, authenticated with check (true);
create index if not exists pit_wall_results_leaderboard_idx
  on public.pit_wall_results (schema_version, track, session_type, generator_version, balance_version, track_pack_version, weather_seed);
