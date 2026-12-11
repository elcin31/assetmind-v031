#!/usr/bin/env bash
# Spin up a fresh PostgreSQL instance without a network or mounted data volumes.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
instance=$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine)
trap 'docker stop "$instance" >/dev/null' EXIT
sql() { docker exec -i "$instance" psql -X -v ON_ERROR_STOP=1 -U postgres "$@"; }
for attempt in {1..60}; do
  docker exec "$instance" pg_isready -U postgres -h /var/run/postgresql >/dev/null && break
  sleep 1
done
sql <<'SQL'
create schema auth;
create role anon;
create role authenticated;
create role service_role;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('request.jwt.claim.sub',true)::uuid
$$;
grant usage on schema auth to authenticated;
SQL
git show e592f86a:supabase/schema.sql | sql
files=(supabase/migrations/20261210*.sql)
for file in "${files[@]}"; do sql < "$file"; done
sql <<'SQL'
insert into auth.users(id,email) values ('11111111-1111-4111-8111-111111111111','a@example.test'), ('22222222-2222-4222-8222-222222222222','b@example.test');
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
insert into public.investment_decisions(id,decision) values('33333333-3333-4333-8333-333333333333','{"id":"33333333-3333-4333-8333-333333333333","symbol":"TEST","date":"2026-03-01","thesis":"test"}');
do $$begin if (select count(*) from public.investment_decisions)<>1 then raise exception 'owner read failed';end if;end$$;
set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$begin if exists(select from public.investment_decisions) then raise exception 'owner isolation failed';end if;end$$;
reset role;
insert into public.portfolios (id,user_id) values ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111');
insert into public.transactions (portfolio_id,user_id,transaction_id,date,executed_at,type,amount,value_before_flow) values
('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','cash','2026-01-02','2026-01-02T09:00:00Z','DEPOSIT',1000,0),
('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','tax','2026-01-03','2026-01-03T09:00:00Z','TAX',3,null);
SQL
for ((i=${#files[@]}-1;i>=0;i--)); do sql < "supabase/rollback/${files[i]##*/}"; done
sql <<'SQL'
do $$ begin
  if has_table_privilege('authenticated','public.investment_decisions','SELECT')
    or (select count(*) from public.investment_decisions) <> 1
    or (select count(*) from public.transactions where type='TAX' and amount=3) <> 1
    or (select count(*) from public.transactions where archived_value_before_flow=0) <> 1
  then raise exception 'rollback lost records or left journal access enabled'; end if;
end $$;
SQL
for file in "${files[@]}"; do sql < "$file"; done
sql <<'SQL'
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$ begin
  if (select count(*) from public.investment_decisions) <> 1
    or (select count(*) from public.transactions where value_before_flow=0) <> 1
    or (select count(*) from public.transactions where type='TAX' and amount=3) <> 1
  then raise exception 'reapplication lost records or ownership'; end if;
end $$;
SQL
echo "PASS three forward migrations, three rollbacks, reapplication, data retention and journal owner isolation"
