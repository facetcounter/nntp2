---
name: branches-and-worktrees
description: Read this when you start a piece of work, make a branch, commit, push, open a pull request, or make or remove a worktree with `scripts/worktree.sh`, or are asked what is unfinished or can be cleaned up.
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

## What is left to do

1. Run `npm run work-status` first when you are asked what is unfinished, what
   needs a pull request or what can be cleaned up. It asks git and GitHub the
   same questions every time, so none is forgotten.
2. Name a checkout that is somewhere else as an argument, such as
   `npm run work-status -- ~/work/nntp2/nntp2-facetcounter`. It only reads
   there, and never fetches.
3. Remove what is under "Safe to remove" with the commands it prints, when the
   user asked for a clean-up. Leave out `git push origin --delete`, and give
   it to the user to run, because the user is the one who pushes.
4. Decide about "Unfinished" and "Needs a look" by reading the work, and ask
   the user when it could be wanted. The script cannot tell whether work is
   finished, or whether other work has replaced it.
5. Never add `--force` or `-D` to make a removal work. Git refuses when there
   is work that would be lost.

## Worktrees

A worktree is a second checkout of this repository, on its own branch, that
shares one `.git` directory with the main checkout. Use one for each piece of
work that runs at the same time as other work.

1. Make a worktree with `scripts/worktree.sh <branch> [<user dir>]`. It
   creates the branch from `origin/main` in
   `../nntp2-worktrees/<branch>`, writes the worktree's `config/local.json`,
   trusts its `mise.toml` and runs `npm ci`. If one of these fails, it takes
   the worktree and the branch away again, so it can be run again.
2. A user directory holds `me/` and `connections/`. The default is the
   user the main checkout acts as: the worktree gets a copy of its
   `config/local.json`, with the paths written in full. Pass a simulated user's directory,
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
   a simulated user, or on a branch of the content repositories, so a
   half-built branch cannot change your real content.
6. Run the app in a worktree on a port no other checkout uses:
   `PORT=4002 npm start`, or for every user at once `PORT=4100 npm run sim`.
   Two servers on one port fail, and one checkout's page would otherwise
   talk to the other's server.
7. When the pull request is merged or closed, remove the worktree with
   `git worktree remove ../nntp2-worktrees/<branch>` from the main checkout,
   then delete the branch with `git branch -d <branch>`. Nothing in the
   worktree needs saving: the key and content stay in the user directory.

## Branches of content repositories

1. Try things out with real identities on a branch of the content
   repositories, with `npm run sim -- --branch <name>`, as "Experiments on a
   branch" in the [README](../../../README.md#experiments-on-a-branch) says.
   Never publish test content to a default branch: everyone reads it.
2. Never switch the branch of a user's real `me/`. An experiment has its own
   checkout, so a reset can delete it whole and cannot lose real content.
3. Delete a branch from GitHub only through `deleteRemoteBranch` in
   `src/git.ts`, which refuses the default branch.
4. A worktree given a user of an experiment takes that user's `local.json`,
   which names the branch and the real key file.
5. An experiment pushes to public repositories, and a deleted branch can
   leave copies. Ask the user before you publish to GitHub, on any branch.

## Tests

1. Tests never depend on `config/local.json`. A test of the default settings
   loads a copy of the committed files in `config/` alone, as
   `test/config.test.ts` does, so it passes in every worktree.
