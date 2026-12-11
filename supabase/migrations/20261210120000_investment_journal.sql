begin;
create table if not exists public.investment_decisions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  decision jsonb not null check (jsonb_typeof(decision) = 'object'
    and decision ?& array['symbol','date','thesis','id']
    and decision->>'id' = id::text
    and length(decision->>'thesis') between 1 and 20000),
  updated_at timestamptz not null default now(),
  primary key(user_id,id)
);
alter table public.investment_decisions enable row level security;
revoke all on public.investment_decisions from anon, public;
grant select,insert,update on public.investment_decisions to authenticated;
create policy decisions_owner_select on public.investment_decisions for select to authenticated using(user_id=(select auth.uid()));
create policy decisions_owner_insert on public.investment_decisions for insert to authenticated with check(user_id=(select auth.uid()));
create policy decisions_owner_update on public.investment_decisions for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
commit;
