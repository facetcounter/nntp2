#!/usr/bin/env bash
# Runs the local app for several users at once, each on its own port: you,
# as this checkout's configuration says, on 4000, and each simulated user in
# nntp2-sim/ beside the main checkout on 4001, 4002 and so on, in name order.
# Name users to run only those; "me" is you. Set PORT to start somewhere
# other than 4000, such as in a worktree. Each page opens in the browser once
# its server answers, unless you pass --no-open. Ctrl-C stops them all.
# See "Simulating several users" in the README.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
# The main checkout holds the shared .git directory, so this finds nntp2-sim
# from a worktree too.
main=$(cd "$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
sim="${NNTP2_SIM_DIR:-$(dirname "$main")/nntp2-sim}"
base=${PORT:-4000}
case "$base" in *[!0-9]* | '') echo "bad PORT $base" >&2; exit 2 ;; esac

# Every simulated user: a directory in nntp2-sim holding me/ and connections/.
all=()
if [ -d "$sim" ]; then
  for d in "$sim"/*/; do
    d=${d%/}
    [ -d "$d/me" ] && [ -d "$d/connections" ] && all+=("$(basename "$d")")
  done
fi

# A simulated user's port goes by their place among all of them, so each
# keeps the same port whether or not the others are running.
port_of() {
  local i=0 n
  for n in ${all[@]+"${all[@]}"}; do
    i=$((i + 1))
    [ "$n" = "$1" ] && { echo $((base + i)); return; }
  done
  return 1
}

open_pages=1
wanted=()
for arg in "$@"; do
  case "$arg" in
    --no-open) open_pages=0 ;;
    -*) echo "usage: scripts/sim.sh [--no-open] [me | <simulated user>]..." >&2; exit 2 ;;
    *) wanted+=("$arg") ;;
  esac
done
node=(node)
command -v mise >/dev/null && node=(mise exec -C "$here" -- node)

# The public key a content repository holds: the name of its one tree. Prints
# nothing, and still succeeds, for a user who has not made an identity yet.
key_of() {
  ls "$1" 2>/dev/null | grep -E '^[0-9a-f]{64}$' | head -1 || true
}

if [ ${#wanted[@]} -eq 0 ]; then
  # Everyone, but each identity once: a simulated user who is a copy of you,
  # or of someone already started, would open the same person twice.
  me_dir=$("${node[@]}" --input-type=module -e "import { config } from '$here/src/config.ts'; console.log(config.meDir)")
  seen=" $(key_of "$me_dir") "
  wanted=(me)
  for name in ${all[@]+"${all[@]}"}; do
    key=$(key_of "$sim/$name/me")
    if [ -n "$key" ] && [[ "$seen" == *" $key "* ]]; then
      echo "skipping $name: the same public key as a user already started. Name it to run it anyway."
      continue
    fi
    seen="$seen$key "
    wanted+=("$name")
  done
fi
for name in "${wanted[@]}"; do
  [ "$name" = me ] && continue
  port_of "$name" >/dev/null || { echo "no simulated user $name in $sim" >&2; exit 2; }
done

# Refuse ports already in use, such as by another run of this script, before
# starting anything. curl exits 7 when nothing is listening.
for name in "${wanted[@]}"; do
  if [ "$name" = me ]; then port=$base; else port=$(port_of "$name"); fi
  status=0
  curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$port/" || status=$?
  if [ "$status" != 7 ]; then
    echo "port $port, for $name, is already in use. Is the app already running? Stop it, or set PORT to start elsewhere." >&2
    exit 1
  fi
done

# Stop every server when the script ends, however it ends.
trap 'trap - INT TERM EXIT; kill 0 2>/dev/null' INT TERM EXIT

# Runs one server, with each line of its output marked with the user's name.
run() {
  local name=$1 port=$2
  shift 2
  ( cd "$here" && env "$@" PORT="$port" "${node[@]}" app/server.ts 2>&1 ) |
    while IFS= read -r line; do printf '[%s] %s\n' "$name" "$line"; done &
}

for name in "${wanted[@]}"; do
  if [ "$name" = me ]; then
    run me "$base"
    printf '%-12s http://localhost:%s\n' me "$base"
  else
    port=$(port_of "$name")
    run "$name" "$port" NNTP2_ME_DIR="$sim/$name/me" NNTP2_CONNECTIONS_DIR="$sim/$name/connections"
    printf '%-12s http://localhost:%s\n' "$name" "$port"
  fi
done
# Opens a page in the browser once its server answers. Gives up after a minute.
open_page() {
  local url=$1 i
  for i in $(seq 1 120); do
    if curl -s -o /dev/null "$url/api/status"; then
      if command -v open >/dev/null; then open "$url"; else xdg-open "$url" >/dev/null 2>&1; fi
      return
    fi
    sleep 0.5
  done
}

if [ "$open_pages" = 1 ] && { command -v open >/dev/null || command -v xdg-open >/dev/null; }; then
  for name in "${wanted[@]}"; do
    if [ "$name" = me ]; then open_page "http://localhost:$base" & else open_page "http://localhost:$(port_of "$name")" & fi
  done
fi
echo "Ctrl-C stops them all."
wait
