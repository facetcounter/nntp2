# Experiments on a branch

## Goal

Run the app and the walkthrough with real identities and real GitHub
repositories, then put everything back with one command.

## Design

"Experiments on a branch" in the [README](../../../README.md) says how it
works.

1. One setting, `branch`, for the server and every command. The branch is
   not in the file format or in a `connection` line.
2. Each experiment has checkouts of its own, so a reset deletes them whole.
   Switching the branch of `me/` would put content that is not published at
   risk.
3. A connection without the branch is read from its default branch.
4. An empty repository is refused, because the first branch pushed to it
   becomes the default one.

## Steps

1. The setting, and the branch in `clone`, `update`, `init` and `publish`.
2. `scripts/experiment.ts`, and `--branch` in `scripts/sim.sh`.
3. `scripts/walkthrough.ts`.

## Tests

`test/branch.test.ts`: a publish on a branch leaves the default branch
alone, a checkout on the wrong branch is refused, connections fall back to
the default branch, the default branch is never deleted, and an experiment
starts, carries on and resets.

## Docs and skills

README, the walkthrough, and the app, branches-and-worktrees, commands and
connections skills.

## Done when

`npm run walkthrough` passes and leaves no branch behind, and
`npm run check` passes.

## Result

Built as planned. `npm run walkthrough` passed against GitHub as
facetcounter, brianKantor and philLapsley, and left no branch behind.
