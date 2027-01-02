# Saved settings, in place of the private memory

After: requires-header

## Goal

What nntp2 keeps for its user is called their saved settings, everywhere: in
the app, the README, the commands, the code, and the file in their repository.
"Private memory" says how it is built and not what it is for. A user who
updates loses nothing, and does nothing: their next publish changes the file
over.

## Design

"Private memory" in the [README](../../../README.md#private-memory) and in
[the format](../../format.md#private-memory) say what there is today.

### Decided

The user said these on 2027-01-01.

1. The name is "Saved settings".
2. Everything that has the old name gets the new one: the words, the command,
   the code, the file, its `type`, and the texts its keys are made from.
3. All of it waits for [requires-header](requires-header.md), and the new
   file uses it: it has `requires: saved-settings`.

### Why it waits, and what the header does here

A reader lets `private-memory.txt` be in someone's tree by that exact name
(`src/tree.ts`), and calls a file by any other name a failure.
[requires-header](requires-header.md) makes a reader go by the file and not
by its name. With the header, a reader that has that work and not this one:

1. In the user's own tree, says "update nntp2" and refuses to publish. So an
   older nntp2 on the user's other computer cannot start an empty memory
   beside the new file and publish both.
2. In the tree of someone it reads, shows nothing of them and says to update.
   This is the cost of the header: the file is for its author alone, and it
   still hides them from a reader one release behind, until that reader
   updates. The user chose to use the header.

A 1.0.x reader has neither work. It says that a file in the tree of everyone
who updated fails verification, shows the rest, and publishes nothing from a
repository of its own that has the new file, as "Private memory" in the
format says of an nntp2 from before there was one.

So this work is released after a release that has
[requires-header](requires-header.md), and not in the same one. How long
after is decided at that release, by how many still run 1.0.x.

### The names

| What                       | Today                                | Then                                   |
|----------------------------|--------------------------------------|----------------------------------------|
| In words                   | private memory, your private memory  | saved settings, your saved settings    |
| The file                   | `private-memory.txt`                 | `saved-settings.txt`                   |
| Its `type`                 | `application/x-nntp2-private-memory` | `application/x-nntp2-saved-settings`   |
| The text for `commit`      | `nntp2 private memory commit 1`      | `nntp2 saved settings commit 1`        |
| The text for the slot key  | `nntp2 private memory slot 1`        | `nntp2 saved settings slot 1`          |
| The text for the post key  | `nntp2 private memory post 1`        | `nntp2 saved settings post 1`          |
| In place of the item key   | `<public key>/private-memory.txt`    | `<public key>/saved-settings.txt`      |
| A new header               |                                      | `requires: saved-settings`             |
| The command                | `nntp2 memory show`, `set`           | `nntp2 settings show`, `set`           |
| To publish it alone        | `repository publish --only memory`   | `repository publish --only settings`   |
| The code                   | `src/memory.ts`, `src/own/memory.ts`, `src/verbs/memory.ts`, `app/web/MemoryQuestion.tsx`, `MEMORY_FILE`, `MEMORY_TYPE` | `settings` for `memory` in each |
| The skill                  | `private-memory`                     | `saved-settings`                       |
| The section in the format  | "Private memory"                     | "Saved settings"                       |

What does not change: the `nntp2` number, which stays 1, the headers but for
`requires`, how it is sealed and padded, the JSON inside, and the names of its
four parts. `preferences` is still one of them.

On `alpha` the name in the header is `saved-settings (alpha)`, as
[requires-header](requires-header.md) says of any name there.

### The old file

1. A file under the old name, with the old `type`, opens with the old texts.
   nntp2 keeps that way of reading, and never writes it again. Without it,
   a user who sets nntp2 up from a repository that was last published before
   this work would start with nothing, and not be told.
2. Reading takes `saved-settings.txt` when it is there, and otherwise
   `private-memory.txt`. With both, which only an interrupted publish or
   someone else's hand leaves, it takes them as it takes the memory of
   another computer today: the one that was saved later, whole, with the two
   choices that are merged.
3. Every publish seals the file anew already. It now writes
   `saved-settings.txt` and removes `private-memory.txt` in the same commit.
   On a static host it uploads the one and deletes the other.
4. While the app runs it does not go back to an earlier one than it has read.
   That holds across the two names.
5. Whoever can write to the repository can take the new file away and put an
   old one back under the old name. They can do the same today with the one
   name, as the README says, so this gives them nothing more.
6. A reader lets a file by either name be in someone else's tree, and says
   nothing of it, whatever its headers: `readTree` and `verifyBytes` in
   `src/tree.ts`, and the paths in `src/own/publish.ts`, `src/own/upload.ts`
   and `src/own/repository.ts`.
7. No changeset sees it, as before: this is a new `type` and not a new
   version of the format.

### What is left as it is

1. Plans in `docs/plans/done/`, issues in `docs/issues/fixed/` and the
   records in `docs/reviews/`. They say what was true then.
2. The old names in the format, in a short part of "Saved settings" that says
   how to read a file from before.

## Steps

1. The format: "Saved settings", with the new names, the header, and the part
   for a file from before.
2. `src/seal.ts` and `src/signed.ts`: the new file name, `type` and texts,
   with the old ones kept for reading only.
3. `src/memory.ts` and `src/own/memory.ts`: read either, write the new one,
   remove the old one. Then rename the files.
4. `src/tree.ts`, `src/own/publish.ts`, `src/own/upload.ts`,
   `src/own/repository.ts`, `src/own/host.ts` and `src/statichost.ts`: both
   names wherever the one is let through, fetched, uploaded or set up.
5. `nntp2 settings` and `--only settings`, in `src/cli.ts`, `src/verbs.ts`
   and `src/verbs/`. The old command and the old value are gone, and are not
   kept beside the new.
6. The app: `app/web/`, with every sentence that has the old name.
7. Every other sentence in `src/`. `grep -rIil 'private memory' src app`
   must then find only what reads the old file.
8. The tests, and a file from before in `test/formats/`.
9. The README, the skills, the walkthrough, and the plans and issues that are
   not done.
10. A review in `docs/plans/reviews/`, `saved-settings-review`: the texts for
    the keys changed, and the `crypto-review` skill says what that needs.

## Tests

1. A repository with only `private-memory.txt` from before: the settings are
   read, and after one publish the tree has `saved-settings.txt`, with
   `requires: saved-settings` and the new `type`, and no `private-memory.txt`.
2. The same on a static host: the old file is deleted there.
3. A file sealed with the new texts does not open with the old ones, and the
   other way round.
4. Both files there: the one saved later is taken, with the two choices
   merged, and the next publish leaves one file.
5. While the app runs, an older `private-memory.txt` put in place of a newer
   `saved-settings.txt` is not taken.
6. Set-up from a repository that has only the old file brings the settings
   back.
7. A connection's tree with either file, or both, gives no warning and hides
   nobody.
8. A reader that supports no names, as one from the release before would be,
   says "update nntp2" for its own tree with the new file, and publishes
   nothing.
9. `nntp2 memory show` is an unknown command, and `nntp2 settings show`
   prints the four parts.
10. Every test that was there for the private memory passes under the new
    names.

## Docs and skills

1. [format](../../format.md): "Private memory" becomes "Saved settings", and
   every place that names the file or links to the section.
2. [README](../../../README.md): the section, its 13 or so other mentions,
   the commands, and the list of files.
3. The `private-memory` skill becomes `saved-settings`, with its line in
   `.claude/skills/README.md`. The `app`, `changing-the-format`, `commands`,
   `connections`, `crypto-review`, `front-end`, `keys-and-encryption`,
   `structure` and `verbs` skills each name it.
4. `src/supports.ts` gets the name, as the `changing-the-format` skill then
   says.
5. `docs/walkthrough.md`: the two places that have it.
6. The plans in `todo/`, `ready/` and `reviews/` and the issues in `open/`
   that have the old name, and `private-memory-review`, which keeps its file
   name and says what it reviews under the new one.
7. `CLAUDE.md` and the skills in `nntp2-dev-context`, if any has the name.

## Done when

1. A simulated user who has settings from before updates and publishes, and
   their repository has `saved-settings.txt` and no `private-memory.txt`,
   with every setting as it was, on a git host and on a static host.
2. Nothing in the app, in the output of a command or in the README says
   "private memory".
3. `npm run check` passes.
