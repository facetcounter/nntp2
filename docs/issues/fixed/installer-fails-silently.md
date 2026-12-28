# A failed package download ends the installer with no message

Level: medium
Confirmed: yes

## Where

`install/install.sh`, line 133, and `scripts/worktree.sh`, line 38, at
599642f.

## What happens

`npm ci --silent` hides errors as well, and `set -e` then ends the script. The
last line the user sees says that Node is ready. In `worktree.sh` the worktree
and its branch are left, so running it again says that they exist.

## How to see it

1. Run the installer with a scratch `HOME` and the npm registry set to
   `http://127.0.0.1:9/`.

## What should happen

It says what failed and what to do.

## Result

`install.sh` and `worktree.sh` run `npm ci --loglevel=error`, which shows
errors and nothing else. When Homebrew's tools, Node or the packages cannot be
installed, `install.sh` says which, and to run it again. When a step fails in
`worktree.sh`, it removes the worktree and the branch it just made, so running
it again works. Tests are in `test/install.test.ts` and `test/worktree.test.ts`.
