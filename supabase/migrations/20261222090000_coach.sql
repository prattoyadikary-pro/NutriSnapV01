-- Nuri, the AI coach (Edge Function "coach-chat").
--
-- coach_messages: the conversation. Only the Edge Function writes it (as service_role), so nobody can
--   plant fake coach replies; users can read and delete their own messages (e.g. "clear chat").
-- coach_summaries: a short running summary of older messages, so each request sends only the last
--   20 messages plus the summary.
-- coach_usage: messages per user per local day, for the free limit (like scan_usage).

-- ---------------------------------------------------------------------------
-- coach_messages
-- ---------------------------------------------------------------------------
create table public.coach_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 8000),
  -- Actions the coach took while answering: [{ name, args, ok, summary }]
  tool_calls jsonb check (tool_calls is null or jsonb_typeof(tool_calls) = 'array'),
  created_at timestamptz not null default now()
);

create index coach_messages_user_time_idx on public.coach_messages (user_id, created_at desc, id desc);

alter table public.coach_messages enable row level security;

create policy "Users can read their own coach messages" on public.coach_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can delete their own coach messages" on public.coach_messages
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.coach_messages from anon, authenticated;
grant select, delete on public.coach_messages to authenticated;

-- ---------------------------------------------------------------------------
-- coach_summaries
-- ---------------------------------------------------------------------------
create table public.coach_summaries (
  user_id uuid primary key references auth.users (id) on delete cascade,
  summary text not null default '' check (char_length(summary) <= 4000),
  -- Messages with id <= this are covered by the summary.
  covered_until bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.coach_summaries enable row level security;

create policy "Users can read their own coach summary" on public.coach_summaries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can delete their own coach summary" on public.coach_summaries
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.coach_summaries from anon, authenticated;
grant select, delete on public.coach_summaries to authenticated;

-- ---------------------------------------------------------------------------
-- coach_usage + consume/refund (service_role only)
-- ---------------------------------------------------------------------------
create table public.coach_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  count integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.coach_usage enable row level security;

create policy "Users can read their own coach usage" on public.coach_usage
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.coach_usage from anon, authenticated;
grant select on public.coach_usage to authenticated;

-- Take one message from today's allowance. Returns the new count, or NULL at the limit (nothing changes).
create or replace function public.consume_coach_message(p_user uuid, p_day date, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_count integer;
begin
  if p_limit < 1 then
    return null;
  end if;
  insert into public.coach_usage as cu (user_id, usage_date, count)
  values (p_user, p_day, 1)
  on conflict (user_id, usage_date) do update
    set count = cu.count + 1, updated_at = now()
    where cu.count < p_limit
  returning cu.count into new_count;
  return new_count;
end;
$$;

-- Give a message back (the reply failed), never below zero.
create or replace function public.refund_coach_message(p_user uuid, p_day date)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.coach_usage
  set count = greatest(count - 1, 0), updated_at = now()
  where user_id = p_user and usage_date = p_day;
$$;

revoke all on function public.consume_coach_message(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.refund_coach_message(uuid, date) from public, anon, authenticated;
grant execute on function public.consume_coach_message(uuid, date, integer) to service_role;
grant execute on function public.refund_coach_message(uuid, date) to service_role;
