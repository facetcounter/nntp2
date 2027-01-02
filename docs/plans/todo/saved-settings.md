# Another name for the private memory

After: requires-header

Call the private memory by what it is to the person who has it: the settings
nntp2 keeps for them, with what they stopped reading and what they have seen.
"Private memory" says how it is built and not what it is for.

It waits for [requires-header](requires-header.md) because of the file's
name. A reader lets `private-memory.txt` be in someone's tree by that exact
name (`src/tree.ts`), and says of a file by any other name that it fails
verification. That work makes a reader ignore a signed file it does not know.
Only readers that have it stay quiet about a file with a new name.

## What has the name

1. The words: the README, the app, the walkthrough, the skills and the
   messages of the commands. About 76 files have them.
2. The command `nntp2 memory`, and `src/memory.ts`, `src/own/memory.ts` and
   `src/verbs/memory.ts`.
3. The format: the file `private-memory.txt`, the `type`
   `application/x-nntp2-private-memory`, and the three texts that the keys are
   made from, `nntp2 private memory commit 1`, `slot 1` and `post 1`. The
   file's name is also in the key, in place of an item key.

## What is known

1. A file that was sealed under the old texts, type or name opens only with
   them. So a reader that changes any of these keeps reading the old form too,
   for as long as such a file can exist, and writes only the new one. Every
   publish seals the file anew, so the user's own file changes over with
   their next publish.
2. A user with two computers on different versions would have both files: the
   older nntp2 does not see the new one, starts an empty one and publishes it.
3. The new name for the file goes out in two releases. The first has
   [requires-header](requires-header.md) and still writes
   `private-memory.txt`. A later one writes the new name. Whoever still has
   1.0.x then is told that a file in the tree of everyone who updated fails
   verification, and their own nntp2 publishes nothing from a repository that
   has the new file.

## Open questions

1. The name. "Saved settings" is recommended. "Saved preferences" would be the
   name of the whole and of one part, since `preferences` is one of the four
   parts that `nntp2 memory set` changes. The new name no longer says
   "private", so the first sentence about it has to say that only the user can
   open it.
2. How far it goes: the words alone, the command and the code too, or the
   format as well. The words alone break nothing. The texts for the keys and
   the `type` show to nobody, so changing them costs the old reading code and
   gives nothing that anyone sees.
3. Whether this becomes two plans, one for the words and one for the format,
   since the words wait for nothing.
4. How long after the first release the file's name changes, and how to tell
   how many still run 1.0.x.
5. Whether the `private-memory` skill and the section "Private memory" in the
   format keep their names, which links point to.
