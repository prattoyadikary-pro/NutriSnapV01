-- Daily meal-scan counter, used to limit free users to a few photo analyses a day.
--
-- Only the analyze-meal Edge Function (running with the secret key, as service_role)
-- can change the counter, through consume_scan / refund_scan. Signed-in users can read
-- their own rows (e.g. to show "3 scans left today") but cannot change them.

create table public.scan_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The user's local date (their own time zone), so the count resets at their midnight.
  usage_date date not null,
  count integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

revoke all on public.scan_usage from anon, authenticated;
grant select on public.scan_usage to authenticated;

alter table public.scan_usage enable row level security;

create policy "Users can read their own scan usage" on public.scan_usage
  for select to authenticated using ((select auth.uid()) = user_id);

-- Take one scan from today's allowance. Returns the new count, or NULL if the limit
-- has already been reached (nothing is changed then). Safe under concurrent calls.
create or replace function public.consume_scan(p_user uuid, p_day date, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_count integer;
begin
  insert into public.scan_usage as su (user_id, usage_date, count)
  values (p_user, p_day, 1)
  on conflict (user_id, usage_date) do update
    set count = su.count + 1, updated_at = now()
    where su.count < p_limit
  returning su.count into new_count;

  if new_count is not null and new_count > p_limit then
    -- Only possible if p_limit < 1: undo and report the limit.
    update public.scan_usage set count = count - 1 where user_id = p_user and usage_date = p_day;
    return null;
  end if;
  return new_count;
end;
$$;

-- Give a scan back (the analysis failed), never going below zero.
create or replace function public.refund_scan(p_user uuid, p_day date)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.scan_usage
  set count = greatest(count - 1, 0), updated_at = now()
  where user_id = p_user and usage_date = p_day;
$$;

revoke all on function public.consume_scan(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.refund_scan(uuid, date) from public, anon, authenticated;
grant execute on function public.consume_scan(uuid, date, integer) to service_role;
grant execute on function public.refund_scan(uuid, date) to service_role;
