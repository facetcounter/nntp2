# What a file requires of its reader

## Goal

A file can say by name what a reader has to support to read it. An nntp2 that
lacks the name shows nothing of that author and tells its user why: to update,
that the author is on alpha, or that the author published something no nntp2
can read. A signed file at a path the reader does not know is passed over in
silence. So a later change can add a header, a `type` or a kind of file, and a
reader from before it neither misses it unnoticed nor calls it broken.

## Design

### What is there today

1. A reader skips a header, a field or a `type` it does not know and says
   nothing, as "What a reader must tolerate" in [the format](../../format.md)
   asks.
2. The one signal is a newer `nntp2` number. `checkFormat` in `src/signed.ts`
   throws `NewerFormat`, the file counts as missing, the rest of the author
   shows, and `THEY_ARE_AHEAD` in `src/staticcopy.ts` is said. This stays as
   it is, for a change to what "Changing the format" says no version changes.
3. A file at a path the reader does not know is a problem, "the format has no
   file or directory by this name", from `readTree` and `verifyBytes` in
   `src/tree.ts`. Only `index.json` and `private-memory.txt` are let through,
   by name.

### Decided

The user said these on 2027-01-01.

1. The file that uses something has a header `requires` with its name. There
   is no total for an author, and nothing in the profile.
2. Each reader has a list of the names it supports. It is never published.
3. When a file of an author requires a name the reader lacks, nothing of that
   author shows until it does not. One file is enough.
4. The signature is checked first, so a forged file cannot hide an author.
5. What the reader says:

   | The reader                      | The name     | It says                                           |
   |---------------------------------|--------------|---------------------------------------------------|
   | knows of a newer nntp2          | either       | to update nntp2 to read this author               |
   | has the latest release          | marked alpha | "alpha" beside their name                         |
   | has the latest release          | not marked   | 💀 beside their name, with the name               |
   | has the latest alpha            | either       | 💀 beside their name, with the name               |
   | has no answer about a newer one | either       | that it cannot tell, with "Check for updates"     |

6. A writer on alpha marks a name that is not released as alpha:
   `requires: thing (alpha)`.
7. A name marked alpha is another name than the same one unmarked, because
   what it names can change before it is released. A release that kept the
   shape supports both.
8. The sentence for "alpha" does not tell the reader to change to alpha, and
   has no link.
9. A name is lowercase letters, digits and hyphens, and short, because the
   reader shows it in a sentence. A `requires` that breaks this is a fault
   like a name nobody supports.
10. One post that uses something from alpha hides its author from everyone on
    the release. That is accepted.
11. The mark goes by itself after an update. Nothing is stored.
12. A signed file at a path the reader does not know, with no `requires` the
    reader lacks, is ignored. One that its author did not sign is a problem,
    as today.

### Taken as recommended

The user asked for a ready plan. These were open, and are what was recommended.

1. **The header.** `requires` may be there more than once, with one name
   each. A name matches `[a-z0-9]+(-[a-z0-9]+)*` and has at most 40
   characters. After it there may be one space and `(alpha)`, and nothing
   else. Any signed file may have it.
2. **The list starts empty.** Every reader that has this work reads all of
   the format as it is now. The first name comes with the first change that
   needs one.
3. **A private item** can have it outside and inside. Outside it is about
   what everyone sees of the item, and every reader acts on it. Inside it is
   among the sealed headers, and only a reader that opens the item acts on
   it. Someone who cannot open the item is told nothing.
4. **`index.json` has none.** It is not a signed file with headers. A change
   to it that a reader must not miss uses its `nntp2` number.
5. **A new kind of file is a signed file.** Rule 12 can only pass over what
   the author signed. Something that is not signed goes in `files/`.
6. **Which row holds** comes from `appState` in `src/update.ts`, which reads
   only the disk, so a command can ask too:

   | `appState` says                                   | The reader                 |
   |---------------------------------------------------|----------------------------|
   | `updates` is not empty                            | knows of a newer nntp2     |
   | no `updates`, on `main`, `checkedAt` within a day | has the latest release     |
   | no `updates`, on `alpha`, `checkedAt` within a day | has the latest alpha      |
   | anything else                                     | has no answer              |

   On `alpha`, what is new is measured against `origin/alpha`, which the
   check then fetches too. Today it is always `origin/main`. "Anything else"
   is a copy not made with git, one with no origin, another branch, or a
   check that is older than a day or never was.
7. **When names of both kinds are lacking** on the latest release, the
   skull holds and not "alpha".
8. **The user's own file.** A file in their own tree that requires a name
   their nntp2 lacks is listed by `repository status` with "update nntp2",
   and a publish is refused, as for any problem. It is not offered for
   removal, like a file in a newer format (`src/own/publish.ts`).
9. **The profile.** One that verifies is still read when the author is
   hidden, for their name. One that itself requires a name the reader lacks
   is not read, and the author shows as someone with no valid profile does,
   with the sentence of the row.
10. **Before [violations](../todo/violations.md) is built**, a row with the
    skull hides the author and says its sentence where the warnings of a
    connection are, with "💀" before it. That plan then shows the mark
    wherever their name is, and takes the sentence into its list of rules.
    "alpha" is built here: the word beside their name in the list of
    connections and on their page, with a name for a screen reader.
11. **The sentences**, with Brian as the author and `thing` as the name:
    1. "Brian publishes something this nntp2 cannot read yet. Update nntp2
       to read what they publish."
    2. "Brian uses something that is only in the alpha of nntp2: thing.
       Nothing of theirs shows until it is released."
    3. "Brian published a file that requires "thing", which no nntp2 has.
       Nothing of theirs shows until that file is gone."
    4. "Brian publishes something this nntp2 cannot read: thing. It could
       not tell whether a newer nntp2 can."

### How it is built

1. `src/supports.ts` has the list, and one function that takes the values of
   `requires` in a file and gives the names the reader lacks, each with
   whether it is marked alpha, or throws `InvalidFile` for a value that is
   not a name. The list is an argument with the real one as its default, so
   a test can pass another.
2. `readSigned` calls it after `checkFormat`, and throws `Unsupported`, a
   new class beside `NewerFormat`, that has the names. Nothing else of the
   file is read first.
3. `problem` in `src/tree.ts` puts the names in the `Problem`, as it does
   `newer`. `readTree` returns them as `lacking`, and with any of them it
   returns no `items` and no `sealed`.
4. In `readTree` and `verifyBytes`, a file at a path the format does not
   have goes to `readSigned` with the tree's key. Signed by them: nothing, or
   `Unsupported`. Otherwise the problem of today. A directory the format does
   not have is gone through the same way, file by file.
5. `Copy` in `src/copies.ts` gets `lacking` beside `newer`. Each place that
   reads `newer` gets the other case: `src/copies.ts`, `src/groups.ts`,
   `src/connections.ts`, `src/staticcopy.ts` and `src/own/publish.ts`.
6. One pure function takes `lacking` and an `AppState` and gives the row and
   its sentence. The app and the commands both use it.

### What it cannot do

1. Versions 1.0.x ignore the header. It tells only readers from the release
   that has this work.
2. A reader of a static host gets the files that `index.json` lists, so it
   never meets a file at a path it does not know.
3. It does not say that a newer nntp2 exists when nothing that is read
   requires anything. That could be added by itself.

## Steps

1. The format: the header, the names, what a reader does, and the file at a
   path it does not know.
2. `src/supports.ts` with its tests.
3. `readSigned` and `Unsupported`, for a public item, a profile, and a
   private item outside and inside. Find where an opened private item's
   headers are joined, and check there.
4. `readTree` and `verifyBytes`: `lacking`, no items with any, and the file
   at a path the format does not have.
5. `appState` on `alpha`, and the check that fetches `origin/alpha`.
6. The function for the row and the sentence.
7. Each reader of `newer`, and the user's own tree.
8. The app: the sentence with a connection's warnings, "alpha" beside the
   name, and "Check for updates" with the last row.
9. The README, the skills and the walkthrough.

## Tests

1. A file with no `requires`, and one whose names are all supported, read as
   before.
2. One file with a name the reader lacks: the tree has no items, `lacking`
   has the name, and the profile is still read.
3. The same file with a wrong signature is an ordinary problem, and the rest
   of the author shows.
4. `requires: Thing`, `requires: thing (beta)`, a name of 41 characters and
   two names in one value are each refused as not a name.
5. `thing (alpha)` is lacking for a reader that supports only `thing`, and
   the other way round.
6. A private item with the header inside hides its author from a reader that
   opens it, and not from one that cannot.
7. A signed file at a new path, and one in a new directory, give no problem.
   With a name the reader lacks they give `lacking`. Not signed by the
   author, they give the problem of today.
8. Each row of the table in "Taken as recommended" 6, with both kinds of
   name, and a check that is two days old.
9. The user's own file with such a name stops a publish and is not offered
   for removal.
10. In the app: each of the four sentences, "alpha" beside the name with its
    name for a screen reader, and the author back after the list supports
    the name.

## Docs and skills

1. [format](../../format.md): "Signed files" gets the header. "Verifying"
   gets what a reader does with a name it lacks and with a file at a path it
   does not know. "Changing the format" says when a change takes a name and
   when a new `nntp2` number. "Private memory" no longer says that an older
   nntp2 calls the file a failure, for readers that have this.
2. [README](../../../README.md): what a user is told about someone they read,
   where it says what "Update" does, and `src/supports.ts` in the list of
   files.
3. [changing-the-format skill](../../../.claude/skills/changing-the-format/SKILL.md):
   a rule between 3 and 4. A change that an older reader would miss, and
   must not, adds a name to `src/supports.ts` and writes it in `requires`.
   On `alpha` the name is marked. It also says that a new kind of file is
   signed.
4. [connections skill](../../../.claude/skills/connections/SKILL.md):
   `lacking` beside `newer`, and that an author with any shows nothing.
5. [app skill](../../../.claude/skills/app/SKILL.md): the four sentences and
   where the row comes from.
6. The `release` skill in `nntp2-dev-context`: at a release from `alpha`,
   each name marked alpha gets its released name, and the list keeps the
   marked one when the shape did not change. Its notes for alpha say that
   one post with such a name hides its author from everyone on the release.
7. [violations](../todo/violations.md): that this rule is one of its rules,
   and that it takes over the mark.
8. `docs/walkthrough.md`: nothing, while the list is empty.

## Done when

1. A file with `requires: thing`, signed by a simulated user, hides them
   from another simulated user with each of the four sentences, as the copy
   of the code is on `main` or `alpha`, with and without something new at
   its origin.
2. A signed file at `<public key>/something.txt` in a connection's tree
   gives no warning.
3. `npm run check` passes.
