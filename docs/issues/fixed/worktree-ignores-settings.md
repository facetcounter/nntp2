# A worktree ignores the main checkout's settings

Level: medium
Confirmed: yes

## Where

`scripts/worktree.sh`.

## What happens

With no user directory, the script points the worktree at `me/` in the main
checkout, and not at what the main checkout's `config/local.json` says. The
worktree can then act as another user than the main checkout. A key file or a
branch set there is dropped too.

## How to see it

1. Point `me.dir` in the main checkout at brianKantor, with a `me/` of its own
   there too.
2. Run `scripts/worktree.sh wt-a`.
3. `nntp2 identity show` gives a different user in each.

## What should happen

A worktree that acts as you acts as the main checkout does.

## Result

With no user directory, `scripts/worktree.sh` copies the main checkout's
`config/local.json` into the worktree, with `me.dir`, `connections.dir` and
`walkthrough.chrome` written in full. The other settings mean the same in every
checkout. Tests are in `test/worktree.test.ts`.
