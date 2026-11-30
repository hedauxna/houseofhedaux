-- Apply once to Phase 17 projects. Existing submission dates are unknown.
alter table public.pit_wall_results add column if not exists submitted_at timestamptz;
alter table public.pit_wall_results alter column submitted_at set default now();
