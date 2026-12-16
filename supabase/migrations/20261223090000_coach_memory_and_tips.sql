-- Nuri's memory (facts the user chose to let the coach remember) and the once-a-day tip.
-- Run after 20261222090000_coach.sql.

-- ---------------------------------------------------------------------------
-- coach_memory: one row per remembered fact. The user can read and delete their own facts
-- ("What Nuri knows about me"). Only the coach-chat function (service role) adds facts, and only
-- after the user tapped "Remember" on the card.
-- ---------------------------------------------------------------------------
create table if not exists public.coach_memory (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  fact text not null check (char_length(btrim(fact)) between 3 and 200),
  created_at timestamptz not null default now()
);

create index if not exists coach_memory_user_idx on public.coach_memory (user_id, id);
-- No duplicates (case and spacing ignored).
create unique index if not exists coach_memory_unique_fact on public.coach_memory (user_id, lower(btrim(fact)));

alter table public.coach_memory enable row level security;

drop policy if exists "coach_memory: read own" on public.coach_memory;
create policy "coach_memory: read own" on public.coach_memory
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "coach_memory: delete own" on public.coach_memory;
create policy "coach_memory: delete own" on public.coach_memory
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke insert, update on public.coach_memory from anon, authenticated;
grant select, delete on public.coach_memory to authenticated;
grant all on public.coach_memory to service_role;

-- ---------------------------------------------------------------------------
-- coach_tips: at most one tip per user per local day (the primary key enforces it).
-- tip is null when the day was checked but no tip was shown (e.g. nothing logged yet).
-- ---------------------------------------------------------------------------
create table if not exists public.coach_tips (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  tip text check (tip is null or char_length(tip) <= 400),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.coach_tips enable row level security;

drop policy if exists "coach_tips: read own" on public.coach_tips;
create policy "coach_tips: read own" on public.coach_tips
  for select to authenticated using ((select auth.uid()) = user_id);

revoke insert, update, delete on public.coach_tips from anon, authenticated;
grant select on public.coach_tips to authenticated;
grant all on public.coach_tips to service_role;
