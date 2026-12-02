-- Phase 17.6: additive record boards. Existing submissions are retained.
-- Run in the Supabase SQL Editor before deploying the matching game update.
begin;

create table if not exists public.pit_wall_records (
  board text not null check (char_length(board) between 1 and 40),
  player_id uuid not null,
  track text not null check (char_length(track) between 1 and 100),
  generator_version integer not null check (generator_version > 0),
  balance_version integer not null check (balance_version > 0),
  track_pack_version integer not null check (track_pack_version > 0),
  weather_seed bigint not null check (weather_seed between 0 and 4294967295),
  score_ms bigint not null check (score_ms > 0),
  completed_at timestamptz not null,
  result_id uuid not null,
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (board, player_id, track, generator_version, balance_version, track_pack_version, weather_seed)
);

alter table public.pit_wall_records enable row level security;
revoke all on public.pit_wall_records from anon, authenticated;
grant select on public.pit_wall_records to anon, authenticated;
drop policy if exists "Public record read" on public.pit_wall_records;
create policy "Public record read" on public.pit_wall_records for select to anon, authenticated using (true);
create index if not exists pit_wall_records_board_idx
  on public.pit_wall_records (board, track, generator_version, balance_version, track_pack_version, weather_seed, score_ms, completed_at, result_id);

create or replace function public.pit_wall_submit_record(p_result jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r public.pit_wall_results%rowtype;
  weekend_time bigint;
  candidate record;
begin
  if jsonb_typeof(p_result) is distinct from 'object' then
    raise exception 'Invalid result';
  end if;
  r := jsonb_populate_record(null::public.pit_wall_results, p_result);
  weekend_time := (p_result->>'weekend_time_ms')::bigint;
  if r.result_id is null or r.schema_version is distinct from 1 or r.player_id is null
    or r.player_name is null or char_length(r.player_name) not between 1 and 40
    or r.nationality is null or r.nationality !~ '^[A-Z]{2}$'
    or r.track is null or char_length(r.track) not between 1 and 100
    or r.session_type is null or r.session_type not in
      ('Practice 1', 'Practice 2', 'Practice 3', 'Sprint Qualifying', 'Sprint Race', 'Qualifying', 'Grand Prix')
    or r.weather_seed is null or r.weather_seed not between 0 and 4294967295
    or r.generator_version is null or r.generator_version <= 0
    or r.balance_version is null or r.balance_version <= 0
    or r.track_pack_version is null or r.track_pack_version <= 0
    or r.standard_balance is null or r.driver is null or char_length(r.driver) not between 1 and 100
    or r.team is null or char_length(r.team) not between 1 and 100
    or (r.starting_tyre is null) <> (r.starting_fuel is null)
    or (r.starting_tyre is not null and (char_length(r.starting_tyre) not between 1 and 40
      or r.starting_fuel not between 0.1 and 100))
    or (r.pit_stops is not null and r.pit_stops < 0)
    or (r.fastest_lap_ms is not null and r.fastest_lap_ms <= 0)
    or (r.weekend_best_lap_ms is not null and r.weekend_best_lap_ms <= 0)
    or (r.race_time_ms is not null and r.race_time_ms <= 0)
    or (weekend_time is not null and (weekend_time <= 0 or r.session_type <> 'Grand Prix'
      or r.retired is distinct from false or r.race_time_ms is null or weekend_time < r.race_time_ms))
    or (r.finishing_position is not null and r.finishing_position <= 0)
    or (r.championship_position is not null and r.championship_position <= 0)
    or r.retired is null or r.completed_at is null then
    raise exception 'Invalid result';
  end if;
  if not r.standard_balance then
    return;
  end if;
  for candidate in
    select * from (values
      (case when r.session_type like 'Practice %' then 'Practice' else r.session_type end,
        case when r.session_type in ('Sprint Race', 'Grand Prix')
          then case when not r.retired then r.race_time_ms end else r.fastest_lap_ms end),
      ('Weekend Lap', least(r.weekend_best_lap_ms, r.fastest_lap_ms)),
      ('Weekend Time', weekend_time)
    ) as scores(board, score_ms)
    where scores.score_ms is not null
  loop
    insert into public.pit_wall_records
      (board, player_id, track, generator_version, balance_version, track_pack_version, weather_seed,
        score_ms, completed_at, result_id, result)
    values
      (candidate.board, r.player_id, r.track, r.generator_version, r.balance_version, r.track_pack_version,
        r.weather_seed, candidate.score_ms, r.completed_at, r.result_id, p_result)
    on conflict (board, player_id, track, generator_version, balance_version, track_pack_version, weather_seed)
    do update set score_ms = excluded.score_ms, completed_at = excluded.completed_at,
      result_id = excluded.result_id, result = excluded.result, updated_at = now()
    where (excluded.score_ms, excluded.completed_at, excluded.result_id)
      < (pit_wall_records.score_ms, pit_wall_records.completed_at, pit_wall_records.result_id);
  end loop;
end;
$$;

revoke all on function public.pit_wall_submit_record(jsonb) from public;
grant execute on function public.pit_wall_submit_record(jsonb) to anon, authenticated;

-- Older installed clients still submit to the historical table.
create or replace function public.pit_wall_record_legacy_submission()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.pit_wall_submit_record(to_jsonb(new));
  return new;
end;
$$;
revoke all on function public.pit_wall_record_legacy_submission() from public;
drop trigger if exists pit_wall_record_legacy_submission on public.pit_wall_results;
create trigger pit_wall_record_legacy_submission after insert on public.pit_wall_results
for each row execute function public.pit_wall_record_legacy_submission();

-- Backfill only records that historical rows can establish. They cannot establish
-- a sprint-plus-Grand-Prix total from the same weekend, so no totals are invented.
do $$
declare old_result record;
begin
  for old_result in select to_jsonb(r) as payload from public.pit_wall_results r loop
    perform public.pit_wall_submit_record(old_result.payload);
  end loop;
end;
$$;

commit;
