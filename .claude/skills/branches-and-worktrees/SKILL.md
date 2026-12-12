---
name: branches-and-worktrees
description: Read this when you start a piece of work, make a branch, commit, push, open a pull request, or make or remove a worktree with `scripts/worktree.sh`.
---

# Branches and worktrees

Every change reaches `main` through a pull request. Each piece of work has its
own branch, and work that runs at the same time as other work has its own
worktree.

## Branches

1. Never commit to `main`. Make a branch first. `main` is what people clone
   and run, so every change on it has been through a pull request.
2. Name the branch after the plan it builds: the plan `plans/ready/connect.md`
   is built on the branch `connect`. Then the branch, the plan and the pull
   request are easy to match up. Use lowercase and hyphens.
3. Build one plan on each branch, or a few small plans together when each is
   small and they change the same files. Separate branches for such plans
   would conflict with each other in every shared file, and one pull request
   is easier to review than several that each depend on the last. Name a
   branch of several plans after what they share, such as
   `content-management`, and list the plans in the pull request. Split work
   into its own branch when it is large enough to review on its own.
4. When a plan is finished, move it to `done/` on the same branch, as the
   [plans](../plans/SKILL.md) skill says. A change too small for a plan still
   gets a branch of its own.
5. Start a branch from `origin/main`, freshly fetched, so the pull request
   shows only this work.

## Pull requests

1. The user commits, pushes and opens pull requests. Do not run those
   commands. When work is ready, give the user one block of git commands
   that starts with `cd` into the checkout, so they can review it and run it.
2. Keep each commit message to one line that says what the change does.
3. Run `npm run check` before giving the user the commands. A pull request
   whose check fails wastes the reviewer's time.
4. End the block with `git push`. The user opens the pull request on GitHub,
   so do not put `gh pr create` in the block. Give a title that says what the
   change does, and a body to paste that links the plan, lists what changed,
   and says how it was tested.
5. Never merge a pull request. The user merges.
6. Push fixes from review as new commits on the same branch. Do not force
   push a branch someone is reviewing, because it hides what changed since
   their last read.

## Worktrees

A worktree is a second checkout of this repository, on its own branch, that
shares one `.git` directory with the main checkout. Use one for each piece of
work that runs at the same time as other work.

1. Make a worktree with `scripts/worktree.sh <branch> [<user dir>]`. It
   creates the branch from `origin/main` in
   `../nntp2-worktrees/<branch>`, writes the worktree's `config/local.json`,
   trusts its `mise.toml` and runs `npm ci`.
2. A user directory holds `me/` and `connections/`. The default is the main
   checkout, so the worktree acts as you. Pass a simulated user's directory,
   such as `../nntp2-sim/brianKantor`, to act as them.
3. A worktree has no `me/` or `connections/` of its own. Its
   `config/local.json` points at the user directory, and the key file follows
   `me.dir` as the [README](../../../README.md#configuration) says. Git
   ignores `config/local.json`.
4. Never copy the key file into a worktree, and never link it there. One key
   file kept in one place is one place it can leak from. `/me/` in
   `.gitignore` matches only a directory, so a symbolic link named `me` in a
   worktree is not ignored and can be committed by mistake.
5. Every worktree using the same user directory shares one content
   repository. A change one branch makes in `me/` shows in all of them. When
   a branch writes content, such as a profile change or a publish, run it as
   a simulated user, so a half-built branch cannot change your real content.
6. Run the app in a worktree on a port no other checkout uses:
   `PORT=4002 npm start`, or for every user at once `PORT=4100 npm run sim`.
   Two servers on one port fail, and one checkout's page would otherwise
   talk to the other's server.
7. When the pull request is merged or closed, remove the worktree with
   `git worktree remove ../nntp2-worktrees/<branch>` from the main checkout,
   then delete the branch with `git branch -d <branch>`. Nothing in the
   worktree needs saving: the key and content stay in the user directory.

## Tests

1. Tests never depend on `config/local.json`. A test of the default settings
   loads a copy of the committed files in `config/` alone, as
   `test/config.test.ts` does, so it passes in every worktree.
