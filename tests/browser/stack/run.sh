#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
stack=tests/browser/stack
export TEST_JWT_SECRET
TEST_JWT_SECRET=$(python -c 'import secrets;print(secrets.token_urlsafe(48))')
project=assetmind-qa-$(python -c 'import secrets;print(secrets.token_hex(5))')
compose() { docker compose -p "$project" -f "$stack/compose.yaml" "$@"; }
cleanup() {
  if [[ -n ${gateway_pid:-} ]]; then kill "$gateway_pid" 2>/dev/null || true; fi
  if [[ -n ${vite_pid:-} ]]; then kill "$vite_pid" 2>/dev/null || true; fi
  compose down -v >/dev/null 2>&1
}
trap cleanup EXIT
compose up -d --wait db mail
sql() { compose exec -T db psql -q -X -v ON_ERROR_STOP=1 -U postgres; }
sql <<'SQL'
create schema auth;
create role anon;
create role authenticated;
create role service_role;
create function auth.uid() returns uuid language sql stable as $$
 select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant usage on schema auth to authenticated;
SQL
compose up -d auth
for attempt in {1..60}; do
  curl -fsS http://127.0.0.1:19999/health >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS http://127.0.0.1:19999/health >/dev/null
sql < supabase/schema.sql
compose up -d rest
python "$stack/gateway.py" & gateway_pid=$!
export VITE_SUPABASE_URL=http://127.0.0.1:15431
export VITE_SUPABASE_ANON_KEY
VITE_SUPABASE_ANON_KEY=$(python "$stack/anon-key.py")
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4175 --strictPort >/dev/null & vite_pid=$!
for attempt in {1..30}; do
  curl -fsS http://127.0.0.1:4175 >/dev/null 2>&1 && break
  sleep 1
done
kill -0 "$vite_pid" "$gateway_pid"
python tests/browser/magic-link-local.py
python tests/browser/signup-526-local.py
