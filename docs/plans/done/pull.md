# nntp2 pull

## Goal

A user can bring every connection's copy up to date from the command line,
as "Fetch all" does in the app. A copy always ends up matching what the
connection publishes now, even when they rewrote their history.

## Design

"Workspace" in the [README](../../../README.md) says what the copies in
`connections/` are, and "Reading other people's content" in the
[content skill](../../../.claude/skills/content/SKILL.md) says to show each
connection's content as it is in the newest copy fetched.

1. `nntp2 pull` calls `refreshConnections` in `src/connections.ts`, the
   same function as "Fetch all", and prints one line for each connection:
   its name and when it was fetched, and each warning under it. Strays are
   named under "Not in your profile". A connection that cannot be reached
   is a warning, not a failure: `pull` exits 0.
2. `update` in `src/git.ts` resets a copy to theirs: it fetches, then runs
   `git reset --hard @{upstream}`. It no longer fast-forwards. A connection
   may rewrite their history or force push, and a fast-forward would then
   fail and leave the copy stuck on what they no longer publish. Content
   they removed by rewriting history stops showing, as content skill rule 5
   says it should.
3. `update` does not run `git clean`. The tool never writes into a copy, so
   an untracked file there was put there by hand, and the rule against
   deleting what a user put there applies.
4. A copy with no upstream branch, because nothing was pushed yet, is left
   as it is, as now.

## Steps

1. `src/git.ts`: `update` fetches and resets to `@{upstream}`.
2. `src/cli.ts`: `pull`, and its line in `USAGE`.

## Tests

1. `test/connections.test.ts`: after the connection force pushes a history
   that drops a post, `refreshConnections` leaves a copy without it and
   with the new post.
2. `test/cli.test.ts`: `pull` copies a connection with no copy, prints a
   warning for an unreachable one and still exits 0.

## Docs and skills

1. README: `pull` in the command list, and "Pulling from your connections".
2. Commands skill, under "Connections": copies are reset to theirs, never
   cleaned.

## Done when

1. As philLapsley, connected to brianKantor: brianKantor force pushes a
   history without one post. `nntp2 pull` succeeds, and the post is gone
   from philLapsley's feed.
2. `npm run check` passes.

## Result

Built as planned, on the branch `content-management` with
[disconnect](disconnect.md), [verify](verify.md) and
[edit and remove](edit-and-remove.md).

1. `src/git.ts`: `update` fetches with `--force` and runs
   `git reset --hard @{upstream}`.
2. `src/cli.ts`: `pull`, which prints each connection as
   `<name>: fetched <time>` with its warnings, then the strays. With no
   connections it says how to add one.
3. Tests: in `test/connections.test.ts`, a force push that drops a post,
   with an untracked file in the copy that survives; in `test/cli.test.ts`,
   `pull` with no copy and with an unreachable repository.
4. Docs: the README's command list, its notes and "Pulling from your
   connections". The connection rules moved out of the commands skill into
   a new [connections skill](../../../.claude/skills/connections/SKILL.md),
   because adding these rules took the commands skill past the length the
   writing-skills skill allows.

"Done when" was run against local bare repositories standing in for
GitHub: brianKantor reset his `me/` and force pushed without one post,
`nntp2 pull` as philLapsley exited 0, and the post was gone from his feed.
