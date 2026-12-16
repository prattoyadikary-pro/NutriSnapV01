-- NutriSnap core tables: profiles, meals, meal_items, weight_logs, meal_plans.
--
-- Every table has Row Level Security (RLS) switched on, and each signed-in user can only
-- read and write their own rows. The app talks to the database with the *publishable*
-- key, so these policies are what keep one user's data away from everyone else.
--
-- Body measurements are stored in metric; the units the user prefers are kept alongside
-- so the app can show feet/inches or pounds.

-- ---------------------------------------------------------------------------
-- Shared helper: keep updated_at current on every UPDATE.
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per user, id = auth.users.id
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sex text not null check (sex in ('male', 'female')),
  -- Stored instead of age so it stays correct as years pass.
  birth_year smallint not null check (birth_year between 1900 and 2100),
  height_cm numeric not null check (height_cm between 95 and 255),
  height_unit text not null default 'cm' check (height_unit in ('cm', 'ftin')),
  weight_kg numeric not null check (weight_kg between 24 and 305),
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lb')),
  activity_level text not null
    check (activity_level in ('sedentary', 'light', 'moderate', 'very', 'extreme')),
  -- ISO 3166-1 alpha-2, e.g. 'BD'
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  body_fat_pct numeric check (body_fat_pct is null or body_fat_pct between 3 and 60),
  body_type text check (body_type is null or body_type in ('slim', 'average', 'muscular', 'higher')),
  goal text not null check (goal in ('lose', 'maintain', 'gain', 'bulk')),
  -- Target speed; only set for lose / gain / bulk.
  pace text check (pace is null or pace in ('slow', 'moderate', 'fast')),
  -- Food preference
  diet text not null check (diet in ('nonveg', 'vegetarian', 'vegan', 'halal')),
  -- Allergies or foods to avoid (free text)
  allergies text not null default '' check (char_length(allergies) <= 200),
  -- Daily targets calculated by the app (lib/nutrition.ts) when the profile was saved.
  targets jsonb,
  onboarded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'NutriSnap user profile (onboarding answers + calculated targets).';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- meals: one row per logged meal; totals are kept in sync from meal_items
-- ---------------------------------------------------------------------------
create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_date date not null default current_date,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  -- Path inside the private "meal-photos" bucket: '<user id>/<file name>'
  photo_path text,
  total_calories numeric not null default 0 check (total_calories >= 0),
  total_protein_g numeric not null default 0 check (total_protein_g >= 0),
  total_carbs_g numeric not null default 0 check (total_carbs_g >= 0),
  total_fat_g numeric not null default 0 check (total_fat_g >= 0),
  total_fibre_g numeric not null default 0 check (total_fibre_g >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index meals_user_date_idx on public.meals (user_id, meal_date desc);

create trigger meals_set_updated_at
  before update on public.meals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- meal_items: the foods in a meal
-- ---------------------------------------------------------------------------
create table public.meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.meals (id) on delete cascade,
  food_name text not null check (char_length(btrim(food_name)) between 1 and 120),
  -- Human-readable portion as shown to the user, e.g. '1 cup'
  portion text,
  grams numeric not null default 0 check (grams >= 0),
  calories numeric not null default 0 check (calories >= 0),
  protein_g numeric not null default 0 check (protein_g >= 0),
  carbs_g numeric not null default 0 check (carbs_g >= 0),
  fat_g numeric not null default 0 check (fat_g >= 0),
  fibre_g numeric not null default 0 check (fibre_g >= 0),
  source text not null default 'manual' check (source in ('ai', 'database', 'manual')),
  created_at timestamptz not null default now()
);

create index meal_items_meal_id_idx on public.meal_items (meal_id);

-- Recalculate a meal's totals whenever its items change.
create or replace function public.refresh_meal_totals()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  affected uuid;
begin
  foreach affected in array array_remove(
    array[
      case when tg_op in ('UPDATE', 'DELETE') then old.meal_id end,
      case when tg_op in ('INSERT', 'UPDATE') then new.meal_id end
    ],
    null
  )
  loop
    update public.meals m
    set
      total_calories  = coalesce(s.calories, 0),
      total_protein_g = coalesce(s.protein_g, 0),
      total_carbs_g   = coalesce(s.carbs_g, 0),
      total_fat_g     = coalesce(s.fat_g, 0),
      total_fibre_g   = coalesce(s.fibre_g, 0)
    from (
      select
        sum(i.calories)  as calories,
        sum(i.protein_g) as protein_g,
        sum(i.carbs_g)   as carbs_g,
        sum(i.fat_g)     as fat_g,
        sum(i.fibre_g)   as fibre_g
      from public.meal_items i
      where i.meal_id = affected
    ) s
    where m.id = affected;
  end loop;
  return null;
end;
$$;

create trigger meal_items_refresh_totals
  after insert or update or delete on public.meal_items
  for each row execute function public.refresh_meal_totals();

-- ---------------------------------------------------------------------------
-- weight_logs: one weigh-in per user per day
-- ---------------------------------------------------------------------------
create table public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_date date not null default current_date,
  weight_kg numeric not null check (weight_kg between 24 and 305),
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create index weight_logs_user_date_idx on public.weight_logs (user_id, log_date desc);

-- ---------------------------------------------------------------------------
-- meal_plans: a generated plan, stored as JSON
-- ---------------------------------------------------------------------------
create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  start_date date not null,
  plan jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index meal_plans_user_start_idx on public.meal_plans (user_id, start_date desc);

create trigger meal_plans_set_updated_at
  before update on public.meal_plans
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access: signed-in users only (never anonymous), and only their own rows.
-- ---------------------------------------------------------------------------
revoke all on public.profiles, public.meals, public.meal_items, public.weight_logs, public.meal_plans
  from anon;
grant select, insert, update, delete
  on public.profiles, public.meals, public.meal_items, public.weight_logs, public.meal_plans
  to authenticated;

alter table public.profiles    enable row level security;
alter table public.meals       enable row level security;
alter table public.meal_items  enable row level security;
alter table public.weight_logs enable row level security;
alter table public.meal_plans  enable row level security;

-- profiles (the row's id is the user's id)
create policy "Users can read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Users can create their own profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "Users can update their own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "Users can delete their own profile" on public.profiles
  for delete to authenticated using ((select auth.uid()) = id);

-- meals
create policy "Users can read their own meals" on public.meals
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own meals" on public.meals
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own meals" on public.meals
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own meals" on public.meals
  for delete to authenticated using ((select auth.uid()) = user_id);

-- meal_items (owned through their meal)
create policy "Users can read items of their own meals" on public.meal_items
  for select to authenticated using (
    exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid()))
  );
create policy "Users can add items to their own meals" on public.meal_items
  for insert to authenticated with check (
    exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid()))
  );
create policy "Users can update items of their own meals" on public.meal_items
  for update to authenticated
  using (exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid())))
  with check (exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid())));
create policy "Users can delete items of their own meals" on public.meal_items
  for delete to authenticated using (
    exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid()))
  );

-- weight_logs
create policy "Users can read their own weight logs" on public.weight_logs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own weight logs" on public.weight_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own weight logs" on public.weight_logs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own weight logs" on public.weight_logs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- meal_plans
create policy "Users can read their own meal plans" on public.meal_plans
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own meal plans" on public.meal_plans
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own meal plans" on public.meal_plans
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own meal plans" on public.meal_plans
  for delete to authenticated using ((select auth.uid()) = user_id);
