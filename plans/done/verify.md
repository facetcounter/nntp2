# nntp2 verify

## Goal

A user can check every file in their own tree and in every connection's
copy, and see which fail and why.

## Design

"Verifying" in the [format](../../docs/format.md) says what a valid file
is. `readTree` in `src/tree.ts` already lists every problem in one tree.

1. `nntp2 verify` checks the user's own tree with `publishState`, which
   also checks the key file is ignored, and each connection's tree in its
   copy with `readTree`. It prints, for each tree, how many items verify
   and each problem as `<path>: <reason>`. It prints each connection's
   warnings from `listConnections`, and names strays. It reads only from
   disk and never fetches.
2. It exits 1 if any file fails, or anything would stop a publish. A
   warning, such as a copy not fetched yet, does not change the exit code:
   it is not a file that failed.
3. `verifyConnections(dir, connections)` in `src/connections.ts` returns,
   for each connection, its view, the number of items that verify, and the
   problems in its tree. It never throws.
4. App: a connection whose tree has files that fail gets the warning "N
   files in their tree fail verification. Run `nntp2 verify` to see them."
   `listConnections` reads the tree to count them. The feed already leaves
   such files out.

## Steps

1. `src/connections.ts`: `verifyConnections`, and the warning in `view`.
2. `src/cli.ts`: `verify`.

## Tests

1. `test/connections.test.ts`: a copy with a tampered item reports that
   file and still counts the good ones; `listConnections` warns.
2. `test/cli.test.ts`: `verify` exits 0 on a clean tree and connection,
   and 1 with the tampered file named, for a file in the user's own tree
   and in a copy.

## Docs and skills

1. README: `verify` in the command list.
2. Commands skill: `verify` reads only from disk and never fetches.

## Done when

1. `nntp2 verify` as philLapsley lists his tree and brianKantor's and
   exits 0. After a byte of one of brianKantor's items is changed in the
   copy, it names that file and exits 1.
2. `npm run check` passes.

## Result

Built as planned, on the branch `content-management`.

1. `src/connections.ts`: `verifyConnections`, and in `view` the warning for
   files in a connection's tree that fail. `listConnections` now reads each
   copy's tree to count them.
2. `src/cli.ts`: `verify`, which prints `you: N items verify`, then a line
   for each connection with its problems and warnings, then the strays, and
   exits 1 when any file fails.
3. Tests: a tampered item in `test/connections.test.ts`; a tampered file in
   a copy and in the user's own tree in `test/cli.test.ts`.
4. Docs: README, and the [connections skill](../../.claude/skills/connections/SKILL.md)
   rule 8.

Differences from the plan: none.

"Done when" was run against local bare repositories: `nntp2 verify` as
philLapsley exited 0, then named a changed byte in brianKantor's copy and
exited 1.
