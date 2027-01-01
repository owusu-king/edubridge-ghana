#!/usr/bin/env bash
# Copies the demo school from the local database container to an online database (setup/free-demo.md, step 4), over a
# connection that may drop or damage data: it is sent in small parts, each kept whole or not at all, and a part that
# fails is sent again. Every run starts afresh, so it is safe to repeat. Runs inside the edubridge-db container:
#   docker cp scripts/demo/copy-online.sh edubridge-db:/tmp/copy-online.sh
#   docker exec -e TARGET=$neon edubridge-db bash /tmp/copy-online.sh
# It clears the target first, and refuses to when the target holds a school that is not a demo.
set -uo pipefail

: "${TARGET:?Set TARGET to the online database address (the edubridge_owner one).}"
SOURCE=edubridge_demo
TRIES=${TRIES:-10}
PART_BYTES=${PART_BYTES:-500000}
export PGCONNECT_TIMEOUT=20
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
errors="$work/errors"

# Runs a command until it succeeds; each command here changes everything it should or nothing.
persist() {
  local label=$1 try
  shift
  for ((try = 1; try <= TRIES; try++)); do
    if timeout 300 "$@" >"$work/out" 2>"$errors"; then return 0; fi
    echo "  $label: $(grep -m1 -iE 'error|fatal|failed' "$errors" | cut -c1-140 || true) (try $try of $TRIES)"
    # A wrong address or password does not get better by trying again.
    if grep -qiE 'password authentication failed|could not translate host|does not exist' "$errors"; then break; fi
    sleep 2
  done
  echo "Stopped: $label did not go through. Nothing is lost: run the same command again."
  exit 1
}
online() { persist "$1" psql "$TARGET" -X -v ON_ERROR_STOP=1 -1 -qAt -c "$2"; }

started=$SECONDS
echo "Checking the online database"
online "check" "select to_regclass('public.tenants') is not null"
if [ "$(cat "$work/out")" = t ]; then
  online "check" "select count(*) from tenants where not is_demo"
  if [ "$(cat "$work/out")" != 0 ]; then
    echo "Refused: the online database holds a school that is not a demo."
    exit 1
  fi
fi

echo "Reading the demo school"
pg_dump -U postgres -Fc -f "$work/dump" "$SOURCE" || exit 1
count="select format('%s.%s %s', schemaname, tablename, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]) from pg_tables where schemaname in ('public', 'drizzle') order by 1"
psql -U postgres -d "$SOURCE" -X -qAt -c "$count" >"$work/expected" || exit 1

echo "Clearing what an earlier try left"
online "clear" "drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public; alter schema public owner to pg_database_owner; grant usage on schema public to public"

restore() { persist "$1" pg_restore --no-owner -1 -d "$TARGET" "${@:2}" "$work/dump"; }

echo "Creating the tables"
restore "tables" --section=pre-data

# The rows as text, cut into files of about half a megabyte; a big table is spread over several.
pg_restore --section=data -f - "$work/dump" | LC_ALL=C awk -v dir="$work" -v max="$PART_BYTES" '
  function open_part() {
    file = sprintf("%s/part.%04d", dir, ++n); size = 0
    print "set client_encoding = \047UTF8\047; set standard_conforming_strings = on; set search_path = \047\047;" > file
  }
  BEGIN { open_part() }
  !copying && /^COPY .* FROM stdin;$/ { header = $0; copying = 1; print > file; next }
  !copying && /^SELECT pg_catalog\.setval/ { print > file; next }
  !copying { next }
  $0 == "\\." { print > file; copying = 0; if (size > max) { close(file); open_part() }; next }
  size > max { print "\\." > file; close(file); open_part(); print header > file }
  { print > file; size += length($0) + 1 }
'
parts=("$work"/part.*)
for i in "${!parts[@]}"; do
  if ((i % 10 == 0)); then echo "Sending data: $((i * 100 / ${#parts[@]}))%"; fi
  persist "part $((i + 1)) of ${#parts[@]}" psql "$TARGET" -X -v ON_ERROR_STOP=1 -1 -q -f "${parts[$i]}"
done

# Counted before the rules that keep schools apart are switched on, as they hide rows from this role too.
echo "Checking every table"
online "count" "$count"
if ! diff "$work/expected" "$work/out" >"$work/diff"; then
  echo "Stopped: these tables differ (< here, > online). Run the same command again."
  cat "$work/diff"
  exit 1
fi

echo "Adding indexes and security rules"
restore "rules" --section=post-data
echo "Done in $((SECONDS - started)) s: all $(wc -l <"$work/expected") tables match."
