-- NutriSnap: AI meal plans (usage limits) and Progress tab (goal weight).
--
-- 1. plan_usage: every AI plan or meal swap, so the free limits (1 plan per week, a few swaps
--    per plan) can't be reset by deleting plans. Only the generate-plan Edge Function
--    (service role) reads or writes it.
-- 2. meal_plans: plans are written only by the Edge Function; users can read and delete theirs.
-- 3. profiles.goal_weight_kg: optional goal weight for the Progress chart.

-- ---------------------------------------------------------------------------
-- 1. plan_usage
-- ---------------------------------------------------------------------------
create table public.plan_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('plan', 'swap')),
  plan_id uuid references public.meal_plans (id) on delete set null,
  created_at timestamptz not null default now()
);

create index plan_usage_user_time_idx on public.plan_usage (user_id, created_at desc);
create index plan_usage_plan_idx on public.plan_usage (plan_id) where plan_id is not null;

comment on table public.plan_usage is 'AI meal plan and swap requests, for free-tier limits. Service role only.';

alter table public.plan_usage enable row level security;
-- No policies: signed-in users can't see or change it.
revoke all on public.plan_usage from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. meal_plans: read and delete only (the Edge Function writes them)
-- ---------------------------------------------------------------------------
drop policy if exists "Users can create their own meal plans" on public.meal_plans;
drop policy if exists "Users can update their own meal plans" on public.meal_plans;
revoke insert, update on public.meal_plans from authenticated;

alter table public.meal_plans
  add column if not exists days smallint not null default 1 check (days in (1, 7)),
  add column if not exists budget text not null default 'medium' check (budget in ('low', 'medium', 'high'));

create index if not exists meal_plans_user_created_idx on public.meal_plans (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. profiles.goal_weight_kg
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists goal_weight_kg numeric
    check (goal_weight_kg is null or goal_weight_kg between 24 and 305);
