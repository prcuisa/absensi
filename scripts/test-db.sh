#!/usr/bin/env bash
# Runs the database migrations and SQL tests against a throwaway local Postgres.
# Requires PostgreSQL server binaries (initdb, pg_ctl) on PATH or in /usr/lib/postgresql/*/bin.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"

WORK="$(mktemp -d)"
PORT="${TEST_PG_PORT:-54329}"
cleanup() { pg_ctl -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

RUN_AS=""
if [ "$(id -u)" = "0" ]; then
  # Postgres refuses to run as root.
  id postgres >/dev/null 2>&1 || useradd -m postgres
  chown -R postgres "$WORK"
  RUN_AS="runuser -u postgres --"
fi

$RUN_AS initdb -D "$WORK/data" -U postgres -A trust >/dev/null
$RUN_AS pg_ctl -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/pg.log" -w start >/dev/null

PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)

echo "→ Supabase stub"
"${PSQL[@]}" -f "$ROOT/supabase/tests/00_supabase_stub.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ migration $(basename "$f")"
  "${PSQL[@]}" -f "$f" >/dev/null
done
echo "→ tests"
# All test files share one session so later files can reuse the fixtures.
cat "$ROOT"/supabase/tests/[1-9]*.sql | "${PSQL[@]}" -f - 2>&1 >/dev/null | sed 's/^psql:.*NOTICE:  /  /'

echo "→ seed (fresh database)"
"${PSQL[@]}" -c "create database seedcheck" >/dev/null
SEED=(psql -h "$WORK" -p "$PORT" -U postgres -d seedcheck -v ON_ERROR_STOP=1 -q)
"${SEED[@]}" -f "$ROOT/supabase/tests/00_supabase_stub.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do "${SEED[@]}" -f "$f" >/dev/null; done
"${SEED[@]}" -f "$ROOT/supabase/seed.sql" >/dev/null
"${SEED[@]}" -At -c "select 'seed: ' || (select count(*) from public.employees) || ' employees, ' || (select count(*) from public.organization_members) || ' members, ' || (select count(*) from public.attendance_sessions) || ' sessions, ' || (select count(*) from public.attendance_events) || ' events'"
