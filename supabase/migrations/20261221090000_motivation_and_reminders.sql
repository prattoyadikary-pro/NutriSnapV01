-- Motivation (streaks, achievements, XP, health score, weekly recap) and reminders.
-- Everything is computed from the user's own rows; RLS keeps every user to their own data.

-- ---------------------------------------------------------------------------
-- meals.source: where a meal came from, so following a meal plan can earn XP
-- ---------------------------------------------------------------------------
alter table public.meals
  add column source text not null default 'manual' check (source in ('scan', 'manual', 'plan'));

update public.meals set source = 'scan' where photo_path is not null;

-- Same as before, plus the meal's source ('scan' when there is a photo, unless given).
create or replace function public.log_meal(p_meal jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_id uuid;
  item_count integer;
  meal_source text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Items must be a list' using errcode = '22023';
  end if;
  item_count := jsonb_array_length(p_items);
  if item_count < 1 or item_count > 30 then
    raise exception 'A meal needs 1 to 30 items' using errcode = '22023';
  end if;

  meal_source := coalesce(
    nullif(p_meal ->> 'source', ''),
    case when nullif(p_meal ->> 'photo_path', '') is not null then 'scan' else 'manual' end
  );

  insert into public.meals (meal_date, meal_type, photo_path, created_at, source)
  values (
    coalesce((p_meal ->> 'meal_date')::date, current_date),
    p_meal ->> 'meal_type',
    nullif(p_meal ->> 'photo_path', ''),
    coalesce((p_meal ->> 'created_at')::timestamptz, now()),
    meal_source
  )
  returning id into new_id;

  insert into public.meal_items (
    meal_id, food_name, local_name, portion, grams, calories, protein_g, carbs_g, fat_g, fibre_g,
    source, confidence, food_id, ai_grams
  )
  select new_id, x.food_name, nullif(x.local_name, ''), nullif(x.portion, ''),
         coalesce(x.grams, 0), coalesce(x.calories, 0), coalesce(x.protein_g, 0),
         coalesce(x.carbs_g, 0), coalesce(x.fat_g, 0), coalesce(x.fibre_g, 0),
         coalesce(x.source, 'manual'), x.confidence, x.food_id, x.ai_grams
  from jsonb_to_recordset(p_items) as x(
    food_name text, local_name text, portion text, grams numeric, calories numeric,
    protein_g numeric, carbs_g numeric, fat_g numeric, fibre_g numeric, source text,
    confidence numeric, food_id uuid, ai_grams numeric
  );

  return new_id;
end;
$$;

revoke all on function public.log_meal(jsonb, jsonb) from public, anon;
grant execute on function public.log_meal(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- add_water_glass: add (or remove) glasses in one atomic step.
-- Used by the app and by the "Log water" button on a reminder, so taps from both never overwrite each other.
-- ---------------------------------------------------------------------------
create or replace function public.add_water_glass(p_date date, p_delta integer default 1)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result integer;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_delta not between -40 and 40 then
    raise exception 'Change must be between -40 and 40' using errcode = '22023';
  end if;
  if p_date not between current_date - 31 and current_date + 1 then
    raise exception 'Date out of range' using errcode = '22023';
  end if;

  insert into public.water_logs (log_date, glasses)
  values (p_date, greatest(0, least(40, p_delta)))
  on conflict (user_id, log_date) do update
    set glasses = greatest(0, least(40, public.water_logs.glasses + p_delta)),
        updated_at = now()
  returning glasses into result;
  return result;
end;
$$;

revoke all on function public.add_water_glass(date, integer) from public, anon;
grant execute on function public.add_water_glass(date, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- user_achievements: badges already unlocked (so each one is celebrated once, on any phone)
-- ---------------------------------------------------------------------------
create table public.user_achievements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  achievement text not null check (achievement ~ '^[a-z0-9_]{1,40}$'),
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement)
);

alter table public.user_achievements enable row level security;

create policy "Users can read their own achievements" on public.user_achievements
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can add their own achievements" on public.user_achievements
  for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on public.user_achievements from anon;
revoke update, delete, truncate on public.user_achievements from authenticated;
grant select, insert on public.user_achievements to authenticated;

-- ---------------------------------------------------------------------------
-- reminder_settings: one settings document per user (survives reinstalling the app)
-- ---------------------------------------------------------------------------
create table public.reminder_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  settings jsonb not null check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) < 16000),
  updated_at timestamptz not null default now()
);

alter table public.reminder_settings enable row level security;

create policy "Users can read their own reminder settings" on public.reminder_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can add their own reminder settings" on public.reminder_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can update their own reminder settings" on public.reminder_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.reminder_settings from anon;
revoke delete, truncate on public.reminder_settings from authenticated;
grant select, insert, update on public.reminder_settings to authenticated;

-- ---------------------------------------------------------------------------
-- motivation_stats: per-day summary (meals, nutrients, different foods, water) since p_from,
-- plus lifetime counts. Security invoker: it only ever sees the caller's own rows.
-- ---------------------------------------------------------------------------
create or replace function public.motivation_stats(p_from date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with m as (
    select meal_date as day,
           count(*)::int as meals,
           count(*) filter (where source = 'scan')::int as scan_meals,
           count(*) filter (where source = 'plan')::int as plan_meals,
           round(sum(total_calories))::int as calories,
           round(sum(total_protein_g), 1) as protein_g,
           round(sum(total_fibre_g), 1) as fibre_g
    from public.meals
    where meal_date >= greatest(p_from, current_date - 800)
    group by meal_date
  ),
  f as (
    select me.meal_date as day, count(distinct lower(trim(i.food_name)))::int as foods
    from public.meal_items i
    join public.meals me on me.id = i.meal_id
    where me.meal_date >= greatest(p_from, current_date - 800)
    group by me.meal_date
  ),
  w as (
    select log_date as day, glasses
    from public.water_logs
    where log_date >= greatest(p_from, current_date - 800) and glasses > 0
  ),
  days as (
    select coalesce(m.day, w.day) as day,
           coalesce(m.meals, 0) as meals,
           coalesce(m.scan_meals, 0) as scan_meals,
           coalesce(m.plan_meals, 0) as plan_meals,
           coalesce(m.calories, 0) as calories,
           coalesce(m.protein_g, 0) as protein_g,
           coalesce(m.fibre_g, 0) as fibre_g,
           coalesce(f.foods, 0) as foods,
           coalesce(w.glasses, 0) as glasses
    from m
    full join w on w.day = m.day
    left join f on f.day = coalesce(m.day, w.day)
  )
  select jsonb_build_object(
    'days', coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from days d), '[]'::jsonb),
    'distinct_foods', (
      select count(distinct lower(trim(i.food_name)))::int
      from public.meal_items i join public.meals me on me.id = i.meal_id
    ),
    'plans_created', (select count(*)::int from public.meal_plans)
  );
$$;

revoke all on function public.motivation_stats(date) from public, anon;
grant execute on function public.motivation_stats(date) to authenticated;
