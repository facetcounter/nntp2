# Upgrade content when the format changes

## Goal

When a new version of nntp2 changes the format, a user can bring their own
profile and posts forward to it with one button, from any older version,
however old. Until they do, people on the new version still read them.
Someone on an old version who meets a newer file is told to update nntp2.

This is the content half. [Update from the app](update-app.md) brings the
code up to date and does not touch `me/`. Neither has to be built first.

The plan builds all of this while the format is still version 1, with no
changeset in the list. Step 2, the message, has to be in people's copies
before the first breaking change, because old code cannot be taught
anything later.

## Design

Most changes to the format do not need this. "Changing the format" in the
[format](../../format.md) says to add an optional header or a new
`type`, which old files and old readers survive. It also lists the parts
that no version may change, which everything below depends on.

### Changesets

A changeset takes one file from one format version to the next, as a
changeset in Liquibase does for a database.

```ts
export interface Changeset {
  /** What changed, in one sentence, for the page that offers the upgrade. */
  readonly what: string;
  profile(content: Content): Content;
  item(content: Content): Content;
}
```

1. `Content` is the headers, in file order, and the body. It leaves out
   `sig`, `nntp2` and `author`, which the code around the changeset writes.
   A changeset that changes `id` or `version` is a bug, and the code around
   it throws.
2. Changesets are in `src/changesets/`, one file each, named for the version
   they lead to: `2.ts` goes from 1 to 2. `index.ts` exports them in order as
   `CHANGESETS`. `FORMAT` becomes the length of that list plus 1, so a new
   version cannot be added without its changeset.
3. A file at version 1 reaches version 5 through `2.ts`, `3.ts`, `4.ts` and
   `5.ts`. There is no shortcut from 1 to 5, which would be a second way to
   the same place.
4. A changeset is never deleted, and never changed once it is on `main`.
   Two people would otherwise have different files that both say version 2.
   A mistake in one is put right by the next.
5. A changeset is a pure function: no clock, no random numbers, no other
   file, no network and no Node modules. The same file then always gives the
   same result, in memory and on disk, and in a browser.
6. A changeset works on the headers and not on an `Item` or a `Profile`.
   Those types follow the newest format, and an old changeset must not
   change when they do. It imports nothing from `src/` but types from
   `src/signed.ts`.
7. A changeset keeps every header it does not know, and loses nothing the
   user wrote.
8. It cannot read an encrypted body, so a change to what is inside one needs
   a design of its own.

Liquibase records in a table which changesets have run. Here the `nntp2`
header in each file says which version it is, so there is no second record
to disagree with it, and one repository can hold files at several versions.

### Reading

`readSigned(raw, expected?)` in `src/signed.ts` takes the place of
`parseSigned` and `verifySigned` in `readItem` and `readProfile`:

1. It parses the file, and checks the signature over the bytes as they are,
   whatever the version. `expected` is the public key whose tree the file is
   in, and any other author is refused.
2. A version equal to `FORMAT` is returned as it is.
3. An older version goes through its changesets in memory, and the result is
   returned. Nothing is written. So `readItem` and `readProfile` know only
   the newest format, and a connection who has not upgraded reads as
   everyone else does.
4. A newer version throws `NewerFormat`, a kind of `InvalidFile`. It comes
   after the signature is checked, so a forged file cannot tell someone to
   update. A version that is not a whole number from 1 up, with no leading
   zero, is an `InvalidFile` as any other.
5. What it returns has `format`, the version the file was at.
   `Item` and `Profile` carry it too.

### When someone else is ahead

1. `Problem` in `src/tree.ts` gets `newer: true` when the reason is
   `NewerFormat`.
2. `view` in `src/connections.ts` says, for a connection whose profile or any
   item is newer: "They publish with a newer version of nntp2. Update nntp2
   to read everything they publish." It does not also count those files as
   ones that fail verification.
3. `connect` refuses a repository whose only profile is newer with: "This
   person publishes with a newer version of nntp2. Update nntp2, then try
   again."
4. In the feed a newer item is missing, as any file the reader rejects.
5. The user's own profile can be newer too, when they upgraded on another
   computer. `ownStatus` throws, and the message says to update nntp2.
6. `keepOwnBytes` restores a file that fails verification when the committed
   one verifies. It must leave a `NewerFormat` file alone. Old code would
   otherwise put the old file back over an upgrade that is not published.

### Upgrading

`upgradeOwn(meDir, identity)` in `src/store.ts` upgrades the user's own tree:

1. It calls `keepOwnBytes`, then reads every signed file in
   `<public key>/` and runs the changesets each older one needs.
2. Each result is signed and then read back with `readItem` or `readProfile`
   before anything is written. If one throws, nothing at all is written, and
   the message names the file.
3. An item is signed again in place, at the same path, with the same `id`,
   `version` and `created`. Every `ref` to it still works, and it does not
   show as edited. All its versions are upgraded.
4. The profile is signed again with a new `updated`, because a reader prefers
   the newest profile it has seen.
5. Each file is written beside the tree, at the top of `me/`, and renamed
   over the old one. A crash then never leaves half a file, and a file left
   there is never published, because a publish stages only `<public key>/`.
6. If it stops half way, running it again does the rest: files already at
   the newest version are skipped.
7. A file that fails verification is left as it is. `publishState` already
   lists it.
8. Images are not signed and are not touched.

This is the one exception to "never write over an item file". The format
already lets an author rewrite a version in place. Every other way of
changing an item still writes a new version.

Upgrading publishes nothing. Before a publish, git still has the old files.
After it, the repository's history does. There is no command to go back.

The profile also moves forward by itself: anything that changes it, such as
a new connection, signs it in the newest format. New posts are in the newest
format too. Nothing else moves unless the user asks, because what is
published in the new format cannot be read by people who have not updated.

### What the user sees

| Verb | Reads or changes | Input | Result | Command | Route |
|------|------------------|-------|--------|---------|-------|
| `repository upgrade` | changes | none | `PublishState` | `repository upgrade` | `POST /api/repository/upgrade` |

1. The name is the one the [verbs skill](../../../.claude/skills/verbs/SKILL.md)
   asks for, so it is right whether or not [verbs](verbs.md) is built yet. If
   it is, define it in `src/verbs/repository.ts`.
2. `PublishState` gets `older`: how many of the user's own files are in an
   older format, and `upgrades`: the `what` of each changeset they need, in
   order. `publishState` reads the whole tree already.
3. When `older` is not 0, the profile page shows a section with
   `role="status"`: what changed, how many files, and an "Upgrade" button. It
   says: "Your content still works as it is. After you upgrade and publish,
   people who have not updated nntp2 cannot read it until they do."
4. Files that are older do not stop a publish.
5. The files then show as changed in the publish bar, and "Publish" sends
   them as it sends any change.
6. The command prints the same, and says that nothing is published until the
   user runs `nntp2 publish`.

## Steps

1. Add `readSigned` with `NewerFormat`, and use it in `readItem` and
   `readProfile`. `CHANGESETS` is empty, so `FORMAT` is still 1, and no test
   of reading changes except for the message.
2. Add `newer` to `Problem`, the messages in `view`, `connect` and
   `ownStatus`, and the check in `keepOwnBytes`. This step can be a pull
   request of its own, and should reach people as early as possible.
3. Add `src/changesets/` with the type, the empty list and the code that
   runs it.
4. Save fixtures of version 1 in `test/formats/1/`: a profile with
   connections and an unknown header, a post with an image, an edit, a reply
   and a reaction, signed by a key made for the tests.
5. Write `upgradeOwn`, then `older` and `upgrades` in `publishState`.
6. Add the command and the route, then the section on the profile page.

## Tests

1. The tests of upgrading put two changesets of their own in place of the
   empty list, with `mock.module` from `node:test`. That needs
   `--experimental-test-module-mocks` in the `test` script. One renames a
   header and the other changes a body, so running them out of order fails.
2. A file at version 1 reads as version 3 with both changes, and its bytes on
   disk are the same as before.
3. An old file with one byte changed is refused before any changeset runs.
4. A newer file gives `NewerFormat`. A newer file with a bad signature, or in
   another user's tree, does not.
5. A connection with a newer profile, and one with a single newer item, each
   show the message. `connect` refuses with its own.
6. `keepOwnBytes` leaves a newer file alone.
7. `upgradeOwn` keeps each `id`, `version`, `created` and unknown header. A
   reply to an upgraded post still shows under it, and the post does not show
   as edited. A second run changes nothing.
8. When one changeset throws, no file has changed. When the run is stopped
   after the first file is written, the next run finishes it.
9. Every file in `test/formats/` reads in the newest format, whatever that
   is. Fixtures are added for each new version and never changed, so this
   test fails if a released changeset is changed or deleted.
10. The section shows on the profile page only when `older` is not 0, and the
    button calls the route once.

## Docs and skills

1. "Changing the format" in the [format](../../format.md) says that a
   reader takes an older file forward, and how. "Verifying" says what a
   reader does with a newer one. "Keys" says that publishing a version twice
   gives the same bytes unless the file was upgraded between.
2. "Changing the format" in the
   [structure skill](../../../.claude/skills/structure/SKILL.md) gets the rules
   under "Changesets" above, the steps for adding one, and the exception for
   an upgrade.
3. "Writing items" in the
   [commands skill](../../../.claude/skills/commands/SKILL.md) gets the same
   exception, and the rule that only `upgradeOwn` may use it.
4. The [connections skill](../../../.claude/skills/connections/SKILL.md) says
   what is shown for a connection who is ahead.
5. The README's file list gains `src/changesets/`, its list of commands gains
   `repository upgrade`, and "The local app" describes the section.

## Done when

With a changeset added on a branch that is not merged, Brian's old posts
show in Phil's feed before Brian upgrades, `nntp2 repository upgrade` signs
them again, and Phil still sees them, with their replies, after Brian
publishes. A checkout without the changeset says to update nntp2.
`npm run check` passes.

## Result

Built as planned, with no changeset in the list yet, so the format is still
version 1.

| Part | Files |
|------|-------|
| Reading | `readSigned`, `NewerFormat`, `Changeset` and `changesSince` in `src/signed.ts`, the list in `src/changesets/index.ts`, `src/item.ts`, `src/profile.ts` |
| Someone ahead | `src/tree.ts`, `src/connections.ts`, `keepOwnBytes` and `readOwnProfile` in `src/store.ts`, `src/verbs/verb.ts` |
| Upgrading | `upgradeOwn` and `publishState` in `src/store.ts`, `signedPaths` in `src/tree.ts`, `src/verbs/repository.ts`, `src/cli.ts`, `app/web/Upgrade.tsx` |
| Tests | `test/upgrade.test.ts`, `test/formats.test.ts`, `test/formats/1/`, and cases in the tests that were there |

What differs from the plan:

1. Steps 1 and 2 were not a pull request of their own. The rest was ready at
   the same time, so the message reaches people no later.
2. `repository upgrade` gives a `PublishState` with `upgraded` added: how many
   files it signed and what changed. After an upgrade `older` is 0, so the
   command would otherwise have nothing to print. The verbs skill asks for
   this.
3. `repository changes` also says how many files are older, so someone who
   uses only the command line finds out.
4. A file that its author signed, and that breaks another rule of the format,
   stops the upgrade with its name. Only one whose signature fails, or that
   is newer, is left as it is. A fault in a changeset and a file that was
   already wrong look the same once it has run, and stopping loses nothing.
5. `scripts/format-fixtures.ts` writes the files in `test/formats/`, so that
   the next version gets the same ones. `.gitattributes` stops git from
   changing their bytes.
6. `npm run sim -- --branch <name> --newer <user>` runs someone on a copy of
   the checkout with a trial format one version newer. Scenario 24 of the
   walkthrough uses it to show an upgrade before there is a real one. It is
   `scripts/trial-format.ts` and `scripts/trial-changeset.ts`.

"Done when" was run by hand, with copies of the checkout in which one had a
changeset and one did not.
