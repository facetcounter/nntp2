# Version 1

Build what is listed here, then stop adding and spend a while on polish and
tests, and release. From then on the app has a stable copy that changes
seldom, and what is being built next is on a branch of its own:
[release-channels](release-channels.md).

## Decided

### In, to build

1. `scheduled-offers` and `private-images`, which are built.
2. [private-events](private-events.md), which is built.
3. [tag-list](tag-list.md), which is built.
4. [ghost-post-placeholder](ghost-post-placeholder.md).
5. [github-limit](github-limit.md), as a clear message and no more.
6. [encryption-explainers](encryption-explainers.md), which is built.
7. [release-channels](release-channels.md), without which there is no
   release.
8. [private-memory](private-memory.md), then
   [tab-update-marks](tab-update-marks.md), which keeps its times in it.
9. [have-the-thing](../ready/have-the-thing.md), in a branch of its own right
   after `private-events`.

### In, to check and to decide

1. `git-hosts`, by hand on Codeberg, and
   [try-connecting-hosts](try-connecting-hosts.md) with real accounts.
2. The reviews in `docs/plans/reviews/`, and
   [crypto-review-trials](../todo/crypto-review-trials.md).
3. [ethics](../todo/ethics.md), as far as saying on the day what nntp2 is for.

### After version 1

1. [desktop-app](../todo/desktop-app.md). Version 1 is for people who will run a
   command.
2. [calendar](../todo/calendar.md) and
   [calendar-only-follow](../todo/calendar-only-follow.md).
3. [two-way-connections](../todo/two-way-connections.md) and
   [share-connection](../todo/share-connection.md).
4. [feed-index](../todo/feed-index.md), the measuring included.
5. [image-sizes](../todo/image-sizes.md). The page may jump while images arrive until
   then.
6. [session-log](../todo/session-log.md). The foot of the left column still shows
   the last three things that ended.
7. [private-offers](../ready/private-offers.md). Its plan is complete. An offer
   is public until then.
8. [signed-index](../todo/signed-index.md). Until it is built, someone who can write
   at a user's host can put single older files back beside newer ones. It
   changes the format, so it comes as a changeset with a release.
9. [sanitizers](../todo/sanitizers.md), [violations](../todo/violations.md),
   [imitated-app-text](../todo/imitated-app-text.md) and
   [post-floods](../todo/post-floods.md).
10. [getting-users](../todo/getting-users.md): the front page, the write-up, and the
    test with someone who was not helped. It is pursued once there is a
    release.
11. Every issue in `docs/issues/open/`. A fix that is already being built
    may still merge, as "The release" says.
12. Every other plan in `docs/plans/todo/` that is not named above.

### The format

1. Nothing in the format is checked or frozen for version 1 beyond what
   "Changing the format" in the [format](../../format.md) already says
   no version may change.
2. A change to the format after version 1 is a changeset, as
   [format-upgrades](format-upgrades.md) built them, and it reaches
   people with a release.

### The release

1. The user decides, each time, whether something new merges while the polish
   goes on.
2. The user decides when it is ready.
3. The licences are chosen, and "Licence" in the
   [README](../../../README.md#licence) has them. Nothing about
   [funding](../todo/funding.md) has to be true on the day.
4. There is no announcement to plan and no date.

## Open questions

None.

## Result

Version `1.0.0` is the number in `package.json`, made from `main` on
2026-12-28 as the `release` skill in `nntp2-dev-context` says.

Built or done, of what was in: everything under "In, to build" but
`have-the-thing`, with [release-channels](release-channels.md) in a basic
form, and [try-connecting-hosts](try-connecting-hosts.md).

The user decided on 2026-12-28 to put the rest after version 1, so the
release did not wait for it:

1. [have-the-thing](../ready/have-the-thing.md), which is not built.
2. `git-hosts`, whose check by hand on Codeberg is left.
3. The five reviews in `docs/plans/reviews/`.
4. [crypto-review-trials](../todo/crypto-review-trials.md).
5. [ethics](../todo/ethics.md).

What `release-channels` left to try by hand is in
[release-from-alpha-untried](../../issues/open/release-from-alpha-untried.md).
`npm run check` and the walkthrough were not run for the release.
