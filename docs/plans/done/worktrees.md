# Branches, pull requests and worktrees

## Goal

Every change reaches `main` through a pull request, and several branches can
be worked on at once, each in its own worktree, without copying the key file.

## Design

1. A worktree has no `me/` or `connections/`. `scripts/worktree.sh` writes its
   `config/local.json` with absolute paths to a user directory, by default the
   main checkout. The key file follows `me.dir`, so it stays in one place.
2. Do not copy the key into worktrees: every copy is another place it can
   leak from. Do not symlink `me`: `/me/` in `.gitignore` matches only a
   directory, so a link named `me` shows as untracked and could be committed.
3. Passing a simulated user's directory makes the worktree act as that user,
   so a branch that writes content need not touch your real content.

## Steps

1. Write `scripts/worktree.sh <branch> [<user dir>]`: fetch, add the worktree
   from `origin/main` in `../nntp2-worktrees/<branch>`, write
   `config/local.json`, trust `mise.toml`, run `npm ci`.
2. Make `test/config.test.ts` load only the committed config files, so it
   passes with a `config/local.json` present.
3. Write the `branches-and-worktrees` skill and add it to the skills index
   and `CLAUDE.md`.
4. Add a "Branches and worktrees" section to the README.

## Tests

1. `test/config.test.ts` passes in a worktree whose `config/local.json` points
   elsewhere.
2. Manual: a worktree made for brianKantor shows his profile, has no `me/`, and
   `git status` is clean in it; `git worktree remove` leaves his key in place.

## Docs and skills

README "Development", the new skill, the skills index, `CLAUDE.md`.

## Done when

`scripts/worktree.sh` makes a working worktree and `npm run check` passes.

## Result

Built as planned. Files: `scripts/worktree.sh`, `test/config.test.ts`,
`.claude/skills/branches-and-worktrees/SKILL.md`, `.claude/skills/README.md`,
`CLAUDE.md`, `README.md`.

1. Checked by hand: a trial worktree as brianKantor printed his public key and
   handle, had no `me/`, and `git status` was clean. In it, the old config
   tests failed 2 of 6 and the new ones passed 6 of 6. A symbolic link named
   `me` showed as untracked, which confirms the reason for rule 2 of the
   design. `git worktree remove` succeeded with `node_modules/` and
   `config/local.json` present and left the key in place.
2. No test runs `scripts/worktree.sh` itself, because it fetches from GitHub
   and runs `npm ci`.
