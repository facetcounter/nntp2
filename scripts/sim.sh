#!/usr/bin/env bash
# Runs the local app for several users at once, each on its own port: you,
# as this checkout's configuration says, on 11119, and each simulated user in
# nntp2-sim/ beside the main checkout on 11120, 11121 and so on, in name order.
# Name users to run only those; "me" is you. Set PORT to start somewhere
# other than the `port` setting, 11119, such as in a worktree. Each page opens in the browser once
# its server answers, unless you pass --no-open. Ctrl-C stops them all.
# With --branch, everyone works on that branch of their content repository,
# in a checkout of its own that "npm run experiment -- reset" deletes.
# With --empty, which needs --branch, anyone who has no such checkout yet starts
# with a profile that has only their handle, and not with what they published.
# With --newer, which needs --branch, that user runs a trial nntp2 whose format
# is one version newer. Give it once for each such user.
# See "Simulating several users" in the README.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
# The main checkout holds the shared .git directory, so this finds nntp2-sim
# from a worktree too.
main=$(cd "$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
node=(node)
command -v mise >/dev/null && node=(mise exec -C "$here" -- node)

# The settings, as src/config.ts reads them, one on each line.
settings=$("${node[@]}" --input-type=module -e '
  const [file, beside] = process.argv.slice(1);
  try {
    const { appPort, config, simulationDirIn } = await import(file);
    console.log([appPort(), simulationDirIn(beside), config.meDir].join("\n"));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }' "$here/src/config.ts" "$(dirname "$main")")
{ IFS= read -r base; IFS= read -r sim; IFS= read -r me_dir; } <<<"$settings"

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
branch=
empty=()
newer=()
trial=
wanted=()
usage="usage: scripts/sim.sh [--no-open] [--branch <name> [--empty] [--newer <user>]...] [me | <simulated user>]..."
while [ $# -gt 0 ]; do
  case "$1" in
    --no-open) open_pages=0 ;;
    --branch) [ -n "${2:-}" ] || { echo "$usage" >&2; exit 2; }; branch=$2; shift ;;
    --empty) empty=(--empty) ;;
    --newer) [ -n "${2:-}" ] || { echo "$usage" >&2; exit 2; }; newer+=("$2"); shift ;;
    -*) echo "$usage" >&2; exit 2 ;;
    *) wanted+=("$1") ;;
  esac
  shift
done
# Nobody's real nntp2 can read the trial format, so it never goes on a default branch.
if [ ${#newer[@]} -gt 0 ] && [ -z "$branch" ]; then
  echo "--newer needs --branch: what it publishes is only for trying out" >&2
  exit 2
fi

if [ ${#empty[@]} -gt 0 ] && [ -z "$branch" ]; then
  echo "--empty needs --branch: it is only for a checkout that can be thrown away" >&2
  exit 2
fi

# The public key a content repository holds: the name of its one tree. Prints
# nothing, and still succeeds, for a user who has not made an identity yet.
key_of() {
  ls "$1" 2>/dev/null | grep -E '^[0-9a-f]{64}$' | head -1 || true
}

if [ ${#wanted[@]} -eq 0 ]; then
  # Everyone, but each identity once: a simulated user who is a copy of you,
  # or of someone already started, would open the same person twice.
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

for name in ${newer[@]+"${newer[@]}"}; do
  case " ${wanted[*]} " in
    *" $name "*) ;;
    *) echo "--newer $name: no such user is being started" >&2; exit 2 ;;
  esac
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

# Checkouts on the branch, made now for anyone who has none yet.
if [ -n "$branch" ]; then
  experiment=$("${node[@]}" "$here/scripts/experiment.ts" dir "$branch")
  "${node[@]}" "$here/scripts/experiment.ts" start "$branch" ${empty[@]+"${empty[@]}"} "${wanted[@]}"
fi

# Stop every server when the script ends, however it ends.
trap 'trap - INT TERM EXIT; [ -z "$trial" ] || rm -rf "$trial"; kill 0 2>/dev/null' INT TERM EXIT

if [ ${#newer[@]} -gt 0 ]; then
  trial=$(mktemp -d "${TMPDIR:-/tmp}/nntp2-trial-XXXXXX")
  "${node[@]}" "$here/scripts/trial-format.ts" "$trial"
fi

# Runs one server, with each line of its output marked with the user's name.
run() {
  local name=$1 port=$2 server=(app/server.ts)
  shift 2
  case " ${newer[*]-} " in
    *" $name "*) server=("$trial/app/server.ts") ;;
  esac
  ( cd "$here" && env "$@" PORT="$port" "${node[@]}" "${server[@]}" 2>&1 ) |
    while IFS= read -r line; do printf '[%s] %s\n' "$name" "$line"; done &
}

for name in "${wanted[@]}"; do
  if [ -n "$branch" ]; then
    if [ "$name" = me ]; then port=$base; else port=$(port_of "$name"); fi
    key=$("${node[@]}" -p 'JSON.parse(fs.readFileSync(process.argv[1], "utf8")).identity.keyFile' "$experiment/$name/local.json")
    run "$name" "$port" NNTP2_BRANCH="$branch" NNTP2_KEY_FILE="$key" \
      NNTP2_ME_DIR="$experiment/$name/me" NNTP2_CONNECTIONS_DIR="$experiment/$name/connections" \
      NNTP2_GHOSTS_DIR="$experiment/$name/ghosts" NNTP2_MEMBERS_DIR="$experiment/$name/members" \
      NNTP2_HOSTING_DIR="$experiment/$name/hosting"
    printf '%-12s http://localhost:%s\n' "$name" "$port"
  elif [ "$name" = me ]; then
    run me "$base"
    printf '%-12s http://localhost:%s\n' me "$base"
  else
    port=$(port_of "$name")
    # Their own key and no branch, whatever config/local.json says for you. The
    # path of the key starts at their me/. An empty NNTP2_BRANCH would count as
    # not set, so NODE_CONFIG clears the branch.
    run "$name" "$port" NNTP2_ME_DIR="$sim/$name/me" NNTP2_CONNECTIONS_DIR="$sim/$name/connections" \
      NNTP2_GHOSTS_DIR="$sim/$name/ghosts" NNTP2_MEMBERS_DIR="$sim/$name/members" \
      NNTP2_HOSTING_DIR="$sim/$name/hosting" \
      NNTP2_KEY_FILE=identity.key NNTP2_BRANCH= NODE_CONFIG='{"branch":""}'
    printf '%-12s http://localhost:%s\n' "$name" "$port"
  fi
done
# Opens a page in the browser once its server answers. Gives up after a minute.
open_page() {
  local url=$1 i
  for i in $(seq 1 120); do
    if curl -s -o /dev/null "$url/api/identity/show"; then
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
