#!/usr/bin/env bash
# Makes a worktree for a new branch, ready to work in. Its config/local.json
# points at a user directory outside it, so the key file is never copied.
# See .claude/skills/branches-and-worktrees/SKILL.md.
set -euo pipefail

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
  echo "usage: scripts/worktree.sh <branch> [<user dir>]" >&2
  echo "  <user dir> holds me/ and connections/; the default is the main checkout" >&2
  exit 2
fi
branch=$1

# The main checkout is the one that holds the shared .git directory.
main=$(cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
user=$(cd "${2:-$main}" && pwd)
for d in me connections; do
  [ -d "$user/$d" ] || { echo "no $d/ in $user" >&2; exit 1; }
done
case "$user" in *'"'* | *'\'*) echo "cannot write this path into JSON: $user" >&2; exit 1 ;; esac

dir="$(dirname "$main")/nntp2-worktrees/${branch//\//-}"
[ -e "$dir" ] && { echo "already exists: $dir" >&2; exit 1; }

git -C "$main" fetch --quiet origin main
git -C "$main" worktree add --quiet -b "$branch" "$dir" origin/main

printf '{\n  "me": { "dir": "%s/me" },\n  "connections": { "dir": "%s/connections" }\n}\n' \
  "$user" "$user" > "$dir/config/local.json"

mise=$(command -v mise || echo "$HOME/.local/bin/mise")
"$mise" trust --quiet "$dir/mise.toml"
(cd "$dir" && "$mise" exec -- npm ci --silent)

echo "worktree: $dir"
echo "branch:   $branch, from origin/main"
echo "user:     $user"
