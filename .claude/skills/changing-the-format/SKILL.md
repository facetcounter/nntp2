---
name: changing-the-format
description: Read this when you change the file format in `docs/format.md`, such as a header or a `type`, or touch `src/changesets/`, `readSigned` in `src/signed.ts`, `src/own/upgrade.ts` or `test/formats/`.
---

# Changing the format

[docs/format.md](../../../docs/format.md) defines the format. Why it comes
before the code is in "Content repositories outlive the tools" in the
[structure skill](../structure/SKILL.md).

## Rules

1. Ignore headers you do not know. A newer tool may have written them.
2. Preserve what you do not understand. When a tool rewrites the profile, it
   keeps unknown headers. It never rewrites an item: an edit is a new
   version. The one exception is an upgrade to a newer format, below.
3. Add to the format by adding an optional header or a new `type`. Files
   written before the change must still be valid after it.
4. A change that makes old readers misread new files needs a new value in
   the `nntp2` header, and a changeset. A reader that has not updated treats
   the new files as missing and says to update, so make such a change only
   when rule 3 cannot do it. "Changing the format" in the
   [format](../../../docs/format.md) lists what no version may change.
5. Change `docs/format.md` in the same commit as any change to what the
   code reads or writes.

## Changesets

A changeset takes one file from one format version to the next. `readSigned`
in `src/signed.ts` runs the ones an older file needs, in memory, so the rest
of the code knows only the newest format. `upgradeOwn` in `src/own/upgrade.ts`
writes the result, when the user asks.

1. Each is a file in `src/changesets/` named for the version it leads to:
   `2.ts` goes from 1 to 2. Never add a shortcut across several versions. It
   would be a second way to the same place, and the two would differ.
2. Never delete a changeset, and never change one that is on `main`. Two
   people would otherwise have different files that both say version 2. Put a
   mistake right in the next one.
3. Make it a pure function of the file: no clock, no random numbers, no
   other file, no network and no Node module. Import only types, and only
   from `src/signed.ts`. An `Item` or a `Profile` follows the newest format,
   and an old changeset must not change when they do.
4. Keep every header it does not know, and lose nothing the user wrote.
   Never change `id`, `version`, `nntp2` or `author`: `readSigned` throws.
5. It sees a private item twice: the outer one, as any item, and the whole
   one once it is opened, with the outer `id`, `version` and `created` joined
   to the inner headers and body. Leave the body of an item with the type
   `application/x-nntp2-private` alone, and never change a `to` header:
   `forward` in `src/signed.ts` throws. The people who can open the item stay the same, so
   another `to` would name the wrong ones. The bytes of the slots cannot
   change here: that needs a new `type`, as the
   [keys-and-encryption skill](../keys-and-encryption/SKILL.md) says.

6. It never sees a private memory. `saved` is in the keys of that file, so
   changed headers would not open it: `forward` in `src/signed.ts` gives it
   back as it is, and the tool opens it and seals it anew in the new version. A
   new part in its JSON needs no new version.

## Adding a changeset

1. Write `src/changesets/<version>.ts` and add it to the end of `CHANGESETS`.
   `FORMAT` is the length of that list plus 1, so it follows.
2. Give `what` one sentence that a user understands. The page that offers
   the upgrade shows it.
3. Change the reading and writing code and the format document.
4. When the version is final, run `node scripts/format-fixtures.ts` and
   commit `test/formats/<version>/`. Never change or delete what is in
   `test/formats/`: `test/formats.test.ts` fails when a released changeset
   no longer gives what it did. A `private-memory.txt` is among them, signed
   with the same key as the others, and has to open to the same JSON for ever.
