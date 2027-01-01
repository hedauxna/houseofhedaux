create table if not exists public.breakfinity_scores (
  submission_id uuid primary key,
  player_id uuid not null,
  player_name text not null check (char_length(player_name) between 2 and 24),
  country_code text not null check (char_length(country_code) between 2 and 5),
  campaign_score bigint not null check (campaign_score >= 0),
  cycle_number integer not null check (cycle_number > 0),
  highest_stage integer not null check (highest_stage between 1 and 5),
  runs_completed integer not null check (runs_completed > 0),
  highest_run_score bigint not null check (highest_run_score >= 0),
  total_damage bigint not null check (total_damage >= 0),
  bricks_destroyed bigint not null check (bricks_destroyed >= 0),
  best_combo integer not null check (best_combo >= 0),
  currency_earned bigint not null check (currency_earned >= 0),
  playtime_seconds bigint not null check (playtime_seconds >= 0),
  power_ups_collected integer not null check (power_ups_collected >= 0),
  approved boolean not null default true,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.breakfinity_scores
  add column if not exists submission_id uuid,
  add column if not exists player_id uuid,
  add column if not exists player_name text,
  add column if not exists country_code text,
  add column if not exists campaign_score bigint,
  add column if not exists cycle_number integer,
  add column if not exists highest_stage integer,
  add column if not exists runs_completed integer,
  add column if not exists highest_run_score bigint,
  add column if not exists total_damage bigint,
  add column if not exists bricks_destroyed bigint,
  add column if not exists best_combo integer,
  add column if not exists currency_earned bigint,
  add column if not exists playtime_seconds bigint,
  add column if not exists power_ups_collected integer,
  add column if not exists approved boolean default true,
  add column if not exists received_at timestamptz default now(),
  add column if not exists created_at timestamptz default now();

create index if not exists breakfinity_scores_ranking_idx
  on public.breakfinity_scores
  (campaign_score desc, created_at asc, submission_id asc)
  where approved;
create index if not exists breakfinity_scores_player_time_idx
  on public.breakfinity_scores (player_id, received_at desc);

alter table public.breakfinity_scores enable row level security;
drop policy if exists "Breakfinity scores are publicly readable" on public.breakfinity_scores;
create policy "Breakfinity scores are publicly readable"
  on public.breakfinity_scores for select
  to anon, authenticated
  using (approved);

revoke insert, update, delete on public.breakfinity_scores from anon, authenticated;
grant select on public.breakfinity_scores to anon, authenticated;

create or replace function public.breakfinity_submit_score(p_result jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record public.breakfinity_scores%rowtype;
  v_rank bigint;
  v_player uuid;
  v_submission uuid;
  v_name text;
  v_country text;
begin
  if p_result->>'schema_version' <> '1' then
    raise exception 'Unsupported Breakfinity result schema';
  end if;

  begin
    v_player := (p_result->>'player_id')::uuid;
    v_submission := (p_result->>'submission_id')::uuid;
  exception when others then
    raise exception 'Invalid Breakfinity identifiers';
  end;

  v_name := btrim(coalesce(p_result->>'player_name', ''));
  v_country := upper(coalesce(p_result->>'country_code', ''));
  if char_length(v_name) not between 2 and 24
      or v_name <> btrim(v_name)
      or v_name ~ '[[:cntrl:]<>]' then
    raise exception 'Invalid player name';
  end if;
  if v_country not in (
    'AU','AT','BE','BR','CA','CN','DK','FI','FR','DE','GR','HK','HU','IN','ID',
    'IE','IL','IT','JP','MY','MX','NL','NZ','NO','PH','PL','PT','RO','RU','SG',
    'ZA','KR','ES','SE','CH','TW','TH','TR','UA','AE','GB','US','VN','OTHER'
  ) then
    raise exception 'Invalid country';
  end if;

  select *
  into v_record
  from public.breakfinity_scores
  where submission_id = v_submission;
  if found then
    if v_record.player_id <> v_player then
      raise exception 'Submission identifier is already in use';
    end if;
  else
    if (
      select count(*)
      from public.breakfinity_scores
      where player_id = v_player
        and received_at >= now() - interval '1 hour'
    ) >= 5 then
      raise exception 'Too many submissions; try again later';
    end if;

    insert into public.breakfinity_scores (
      submission_id, player_id, player_name, country_code,
      campaign_score, cycle_number, highest_stage, runs_completed,
      highest_run_score, total_damage, bricks_destroyed, best_combo,
      currency_earned, playtime_seconds, power_ups_collected
    ) values (
      v_submission, v_player, v_name, v_country,
      (p_result->>'campaign_score')::bigint,
      (p_result->>'cycle_number')::integer,
      (p_result->>'highest_stage')::integer,
      (p_result->>'runs_completed')::integer,
      (p_result->>'highest_run_score')::bigint,
      (p_result->>'total_damage')::bigint,
      (p_result->>'bricks_destroyed')::bigint,
      (p_result->>'best_combo')::integer,
      (p_result->>'currency_earned')::bigint,
      (p_result->>'playtime_seconds')::bigint,
      (p_result->>'power_ups_collected')::integer
    )
    returning * into v_record;
  end if;

  select 1 + count(*) into v_rank
  from public.breakfinity_scores better
  where approved
    and (
      better.campaign_score > v_record.campaign_score
      or (
        better.campaign_score = v_record.campaign_score
        and (
          better.created_at < v_record.created_at
          or (
            better.created_at = v_record.created_at
            and better.submission_id < v_record.submission_id
          )
        )
      )
    );

  return jsonb_build_object(
    'submission_id', v_record.submission_id,
    'rank', v_rank,
    'campaign_score', v_record.campaign_score
  );
exception
  when numeric_value_out_of_range or invalid_text_representation then
    raise exception 'Invalid Breakfinity score values';
end;
$$;

create or replace function public.breakfinity_leaderboard(p_limit integer default 100)
returns table (
  rank bigint,
  submission_id uuid,
  player_id uuid,
  player_name text,
  country_code text,
  campaign_score bigint,
  cycle_number integer,
  highest_stage integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    row_number() over (
      order by campaign_score desc, created_at asc, submission_id asc
    )::bigint as rank,
    submission_id,
    player_id,
    player_name,
    country_code,
    campaign_score,
    cycle_number,
    highest_stage
  from public.breakfinity_scores
  where approved
  order by campaign_score desc, created_at asc, submission_id asc
  limit greatest(1, least(coalesce(p_limit, 100), 100))
$$;

revoke all on function public.breakfinity_submit_score(jsonb) from public;
revoke all on function public.breakfinity_leaderboard(integer) from public;
grant execute on function public.breakfinity_submit_score(jsonb) to anon, authenticated;
grant execute on function public.breakfinity_leaderboard(integer) to anon, authenticated;
