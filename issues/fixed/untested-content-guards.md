# Checks that protect the key and the content have no test

Level: medium
Confirmed: yes

## Where

`src/own/` and `src/connections.ts`.

## What happens

Each of these checks works today. With all of them removed at once, `npm test`
still passes, so a later change could lose one unseen.

1. A publish stops when git does not ignore the key file (`keyState` in
   `keyfile.ts`). Only "git tracks it" is tested.
2. `wx` for the key file (`createKeyFile` in `keyfile.ts`). Without it, two
   `identity create` at once both succeed, and one key replaces the other.
3. `wx` for an item (`writeOwnItem` in `items.ts`). Without it, writing a
   version that is there replaces its text.
4. A post that fails leaves an image that was there before it
   (`writeOwnPost` in `items.ts`). Without the check, it deletes the image of
   another post.
5. The check of the id in `removeOwnItem` and `removeOwnVersion`
   (`items.ts`). Without it, the id `..` deletes all of `me/`, with the key.
   The verbs refuse such an id first.
6. Reading each file back before an upgrade writes it (`upgradeOwn` in
   `upgrade.ts`). Without it, a faulty changeset replaces a good file with one
   that does not read.
7. A profile in someone's directory must be signed by them (`readProfile` in
   `connections.ts`). Without it, Brian's profile, put in Phil's directory, is
   shown as Phil's.

## How to see it

1. Remove one, and run `npm test`.

## What should happen

Each has a test that fails without it.

## Result

Each check now has a test that fails when the check is taken out, and passes
with it back. Only tests changed.

1. `test/keyincommits.test.ts`: a key file that git does not ignore stops
   `publish`, which commits and sends nothing. The test in
   `test/publishprofile.test.ts` already failed without it, for
   `publishProfile` alone.
2. `test/keyincommits.test.ts`: a key file that appears after
   `createKeyFile` looked for one is kept, and `createKeyFile` fails. The
   test writes it from a stand-in for `mkdir`, so it does not depend on
   timing.
3. `test/items.test.ts`: writing a version that is there fails, and its
   bytes stay.
4. `test/items.test.ts`: a post that cannot be signed keeps the image that
   another post already has.
5. `test/items.test.ts`: `removeOwnItem` and `removeOwnVersion` refuse `..`,
   and nothing in `me/` changes. Each check was taken out by itself.
6. `test/upgrade.test.ts`: a changeset that gives a profile a bad handle
   stops the upgrade, and no file changes. The two read-backs of an item
   are not reached by a faulty changeset: `readItem` on the old file, and
   the rule that no version may change who a private item is for, refuse
   first. They guard against `writeSigned` and `again` instead, and have no
   test.
7. `test/connections.test.ts`: Brian's profile, put in Phil's directory in
   the copy, is treated as missing.
