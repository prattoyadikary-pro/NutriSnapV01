-- Food database, favourites, richer meal items, and helper functions for search,
-- AI matching and saving a whole meal at once.
--
-- foods: shared reference data (USDA FoodData Central, Bangladeshi foods, ...). Signed-in
-- users can read it; only the SQL Editor / service role can change it (no write policies).
-- favorite_foods: each user's starred foods (own rows only).

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- foods
-- ---------------------------------------------------------------------------
-- Lower-cased name + local names, used for fuzzy search. (array_to_string is only "stable"
-- in general, but it is deterministic for text[], so this wrapper can be immutable and indexed.)
create or replace function public.food_search_text(p_name text, p_local_names text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(p_name || ' ' || coalesce(pg_catalog.array_to_string(p_local_names, ' '), ''))
$$;

create table public.foods (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- Other names people use, e.g. {'bhat', 'ভাত'}
  local_names text[] not null default '{}',
  -- ISO 3166-1 alpha-2; null = eaten everywhere
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  category text,
  -- A typical serving, e.g. 250 g = 1 'plate'
  serving_size numeric check (serving_size is null or serving_size > 0),
  serving_unit text check (serving_unit is null or char_length(serving_unit) between 1 and 40),
  -- Nutrition per 100 g
  calories numeric not null check (calories between 0 and 950),
  protein_g numeric not null default 0 check (protein_g between 0 and 100),
  carbs_g numeric not null default 0 check (carbs_g between 0 and 100),
  fat_g numeric not null default 0 check (fat_g between 0 and 100),
  fibre_g numeric not null default 0 check (fibre_g between 0 and 100),
  -- usda = FoodData Central, fctb = Food Composition Table for Bangladesh,
  -- estimate = recipe-based estimate (to be checked), off = Open Food Facts
  source text not null check (source in ('usda', 'fctb', 'estimate', 'off')),
  -- FDC id, FCTB code, barcode, or our own slug for estimates
  source_ref text not null,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_ref)
);

comment on table public.foods is 'Shared food composition data, nutrition per 100 g.';

create index foods_search_trgm_idx on public.foods
  using gin (public.food_search_text(name, local_names) extensions.gin_trgm_ops);
create index foods_country_idx on public.foods (country_code);

create trigger foods_set_updated_at
  before update on public.foods
  for each row execute function public.set_updated_at();

revoke all on public.foods from anon, authenticated;
grant select on public.foods to authenticated;
alter table public.foods enable row level security;
create policy "Signed-in users can read foods" on public.foods
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- favorite_foods
-- ---------------------------------------------------------------------------
create table public.favorite_foods (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 'db:<foods.id>' or 'off:<barcode>'
  food_key text not null check (food_key ~ '^(db|off):[A-Za-z0-9-]{1,64}$'),
  -- Snapshot of the food (name, per-100 g values, serving) so it shows without a lookup
  food jsonb not null check (jsonb_typeof(food) = 'object' and pg_column_size(food) < 4000),
  created_at timestamptz not null default now(),
  primary key (user_id, food_key)
);

alter table public.favorite_foods enable row level security;
create policy "Users can read their own favourites" on public.favorite_foods
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can add their own favourites" on public.favorite_foods
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can remove their own favourites" on public.favorite_foods
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- meal_items: more detail from scans and the food database
-- ---------------------------------------------------------------------------
alter table public.meal_items
  add column local_name text check (local_name is null or char_length(local_name) <= 120),
  add column confidence numeric check (confidence is null or confidence between 0 and 1),
  add column food_id uuid references public.foods (id) on delete set null,
  -- The AI's own gram estimate, kept when the user changes the portion
  add column ai_grams numeric check (ai_grams is null or ai_grams >= 0);

alter table public.meal_items drop constraint meal_items_source_check;
alter table public.meal_items
  add constraint meal_items_source_check check (source in ('ai', 'database', 'manual', 'off'));

create index meal_items_food_id_idx on public.meal_items (food_id);

-- ---------------------------------------------------------------------------
-- search_foods: fuzzy search for the "Search food" screen
-- ---------------------------------------------------------------------------
create or replace function public.search_foods(q text, p_country text default null, p_limit integer default 25)
returns table (
  id uuid,
  name text,
  local_names text[],
  country_code text,
  serving_size numeric,
  serving_unit text,
  calories numeric,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  fibre_g numeric,
  source text,
  verified boolean,
  score real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with query as (select lower(btrim(q)) as t)
  select f.id, f.name, f.local_names, f.country_code, f.serving_size, f.serving_unit,
         f.calories, f.protein_g, f.carbs_g, f.fat_g, f.fibre_g, f.source, f.verified,
         s.score
  from public.foods f
  cross join query
  cross join lateral (
    select (
      greatest(
        extensions.word_similarity(query.t, public.food_search_text(f.name, f.local_names)),
        extensions.similarity(query.t, lower(f.name))
      )
      -- Words that start the name or contain the query exactly rank first
      + case when lower(f.name) like query.t || '%' then 0.3
             when strpos(public.food_search_text(f.name, f.local_names), query.t) > 0 then 0.15
             else 0 end
      + case when f.country_code = p_country then 0.05 else 0 end
    )::real as score
  ) s
  where char_length(query.t) >= 2
    and (f.country_code is null or p_country is null or f.country_code = p_country)
    and (
      strpos(public.food_search_text(f.name, f.local_names), query.t) > 0
      or extensions.word_similarity(query.t, public.food_search_text(f.name, f.local_names)) >= 0.45
    )
  order by s.score desc, f.verified desc, char_length(f.name)
  limit least(greatest(coalesce(p_limit, 25), 1), 50)
$$;

-- ---------------------------------------------------------------------------
-- match_foods: best database match for each AI-detected item (used by analyze-meal)
-- p_items: [{"name": "...", "local_name": "..." | null}, ...]
-- ---------------------------------------------------------------------------
create or replace function public.match_foods(p_items jsonb, p_country text default null, p_min_score real default 0.55)
returns table (
  idx integer,
  food_id uuid,
  name text,
  serving_size numeric,
  serving_unit text,
  calories numeric,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  fibre_g numeric,
  score real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with items as (
    select (ord - 1)::integer as idx,
           lower(btrim(coalesce(item ->> 'name', ''))) as item_name,
           lower(btrim(coalesce(item ->> 'local_name', ''))) as item_local
    from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end)
      with ordinality as t(item, ord)
    limit 30
  )
  select i.idx, best.id, best.name, best.serving_size, best.serving_unit,
         best.calories, best.protein_g, best.carbs_g, best.fat_g, best.fibre_g, best.score
  from items i
  cross join lateral (
    select f.*, sc.score
    from public.foods f
    cross join lateral (
      select greatest(
        -- whole-name similarity, e.g. 'masoor dal' ~ 'masoor dal (cooked)'
        extensions.similarity(i.item_name, lower(f.name)),
        -- the AI's local name equals or closely matches one of ours, e.g. 'bhat'
        coalesce((
          select max(extensions.similarity(i.item_local, lower(ln)))
          from unnest(f.local_names) as ln
          where i.item_local <> ''
        ), 0),
        -- the AI's name matches one of our local names, e.g. 'khichuri'
        coalesce((
          select max(extensions.similarity(i.item_name, lower(ln)))
          from unnest(f.local_names) as ln
        ), 0)
      )::real
      + case when f.country_code = p_country then 0.05 else 0 end as score
    ) sc
    where (f.country_code is null or p_country is null or f.country_code = p_country)
      and sc.score >= p_min_score
    order by sc.score desc, f.verified desc, (f.country_code is not null) desc
    limit 1
  ) best
$$;

-- ---------------------------------------------------------------------------
-- log_meal: save a meal and its items in one transaction (RLS applies: security invoker)
-- p_meal:  {"meal_date": "YYYY-MM-DD", "meal_type": "lunch", "photo_path": "...", "created_at": "..."}
-- p_items: [{"food_name": "...", "local_name": ..., "portion": ..., "grams": 0, "calories": 0,
--            "protein_g": 0, "carbs_g": 0, "fat_g": 0, "fibre_g": 0, "source": "ai",
--            "confidence": 0.8, "food_id": null, "ai_grams": 150}, ...]
-- ---------------------------------------------------------------------------
create or replace function public.log_meal(p_meal jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_id uuid;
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

  insert into public.meals (meal_date, meal_type, photo_path, created_at)
  values (
    coalesce((p_meal ->> 'meal_date')::date, current_date),
    p_meal ->> 'meal_type',
    nullif(p_meal ->> 'photo_path', ''),
    coalesce((p_meal ->> 'created_at')::timestamptz, now())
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

revoke all on function public.search_foods(text, text, integer) from public, anon;
revoke all on function public.match_foods(jsonb, text, real) from public, anon;
revoke all on function public.log_meal(jsonb, jsonb) from public, anon;
grant execute on function public.search_foods(text, text, integer) to authenticated, service_role;
grant execute on function public.match_foods(jsonb, text, real) to authenticated, service_role;
grant execute on function public.log_meal(jsonb, jsonb) to authenticated;
