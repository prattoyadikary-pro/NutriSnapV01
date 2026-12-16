-- Water tracking (glasses per day) and editing a logged meal in one step.

-- ---------------------------------------------------------------------------
-- water_logs: one row per user per day
-- ---------------------------------------------------------------------------
create table public.water_logs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_date date not null,
  glasses integer not null default 0 check (glasses between 0 and 40),
  -- Size of one glass when it was logged, so totals stay right if the setting changes later.
  glass_ml integer not null default 250 check (glass_ml between 50 and 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, log_date)
);

create trigger water_logs_set_updated_at
  before update on public.water_logs
  for each row execute function public.set_updated_at();

alter table public.water_logs enable row level security;

create policy "Users can read their own water logs" on public.water_logs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can add their own water logs" on public.water_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own water logs" on public.water_logs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own water logs" on public.water_logs
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.water_logs from anon;
grant select, insert, update, delete on public.water_logs to authenticated;

-- ---------------------------------------------------------------------------
-- update_meal: change a meal's type and replace its items in one transaction.
-- Same item format as log_meal. RLS applies (security invoker), so only the owner's meal changes.
-- ---------------------------------------------------------------------------
create or replace function public.update_meal(p_meal_id uuid, p_meal_type text, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item_count integer;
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

  update public.meals set meal_type = p_meal_type where id = p_meal_id;
  if not found then
    raise exception 'Meal not found' using errcode = 'P0002';
  end if;

  delete from public.meal_items where meal_id = p_meal_id;

  insert into public.meal_items (
    meal_id, food_name, local_name, portion, grams, calories, protein_g, carbs_g, fat_g, fibre_g,
    source, confidence, food_id, ai_grams
  )
  select p_meal_id, x.food_name, nullif(x.local_name, ''), nullif(x.portion, ''),
         coalesce(x.grams, 0), coalesce(x.calories, 0), coalesce(x.protein_g, 0),
         coalesce(x.carbs_g, 0), coalesce(x.fat_g, 0), coalesce(x.fibre_g, 0),
         coalesce(x.source, 'manual'), x.confidence, x.food_id, x.ai_grams
  from jsonb_to_recordset(p_items) as x(
    food_name text, local_name text, portion text, grams numeric, calories numeric,
    protein_g numeric, carbs_g numeric, fat_g numeric, fibre_g numeric, source text,
    confidence numeric, food_id uuid, ai_grams numeric
  );
end;
$$;

revoke all on function public.update_meal(uuid, text, jsonb) from public, anon;
grant execute on function public.update_meal(uuid, text, jsonb) to authenticated;
