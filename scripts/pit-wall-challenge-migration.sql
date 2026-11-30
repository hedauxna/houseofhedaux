-- Apply before deploying Phase 17.2. Older submissions remain unchanged.
alter table public.pit_wall_results
  add column if not exists weekend_best_lap_ms bigint check (weekend_best_lap_ms > 0);
