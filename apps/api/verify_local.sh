#!/usr/bin/env bash
# Full from-scratch verification on a LOCAL throw-away PostgreSQL (never touches Supabase).
# Usage: scripts/verify_local.sh [db_name]   (needs psql + a local server; run as a user that may create databases)
set -euo pipefail
DB=${1:-ecet_verify}; ROOT=$(cd "$(dirname "$0")/.." && pwd); PSQL="psql -v ON_ERROR_STOP=1 -q"
python3 "$ROOT/scripts/extract_pdf.py" "$ROOT/data/AP_ECET_2027_Complete_Restart_Timetable.pdf" "$ROOT/data/pdf_extract.json"
python3 "$ROOT/scripts/build_seed.py" "$ROOT/data/pdf_extract.json" "$ROOT/supabase/seed/seed.sql"
$PSQL -d postgres -c "drop database if exists $DB" -c "create database $DB"
for f in tests/00_local_supabase_shim.sql migrations/001_init_schema.sql migrations/002_schema_hardening.sql seed/seed.sql seed/seed.sql seed/validate.sql tests/rls_isolation.sql; do
  echo "### $f"; $PSQL -d $DB -f "$ROOT/supabase/$f" 2>&1 | sed 's/^psql:[^ ]* //'
done
echo "### validation summary"; psql -d $DB -At -f "$ROOT/supabase/seed/validate.sql" | awk '/PASS/{p++} /FAIL/{f++} END{print "PASS="p" FAIL="f+0}'
