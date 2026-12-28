# One change at a time

## Goal

Two changes made at the same moment are both kept, whether they come from two
tabs, or from the app and a command. A change that is cut short, by a full
disk or a closed terminal, leaves the profile as it was before.

## Design

Every change to the profile reads the file, changes a part of it, signs it and
writes all of it again. Two that overlap both read the same profile, and the
second to write undoes the first while both say that they worked. The write
also empties the old file before it fills it, so one that stops halfway leaves
a profile that fails verification, and every verb that needs it then fails.

### The lock

1. `src/own/lock.ts` has `changing(meDir, work)`. It waits until no other
   change to that content repository is running, runs `work`, and gives its
   result.
2. The lock is a transaction, `BEGIN EXCLUSIVE`, on a SQLite file, through
   `node:sqlite`, which is part of Node. The operating system holds it and
   lets go when the program ends, however it ends. So there is never a lock
   left behind to find and clear, as there would be with a file that is made
   and deleted. Nothing is stored in the file.
3. The file is `nntp2-lock` in git's own directory for `me/`, found with
   `git rev-parse --git-path`. It is never published there, and an experiment,
   which has a clone of its own, has a lock of its own. `src/git.ts` exports
   `gitPath` for this.
4. Open the file with a timeout of 0 and try again every 20 to 50 ms, at
   random, while the lock is busy (`errcode` 5). SQLite's own waiting would
   stop the whole server. Any other error is thrown at once.
5. After 10 seconds it gives up: "Another change to your content is still
   being saved. Nothing was changed. Try again in a moment." A verb gives that
   as `Refused`.
6. A call inside a change that holds the lock already goes straight through,
   because `unreact` calls `removeOwnItem`, and nearly everything calls
   `keepOwnBytes`. `AsyncLocalStorage` says which lock the running code holds.
   It stops counting when the lock is let go, so work that nobody waited for
   cannot go on without one.
7. Closing the file in a `finally` lets go of the lock.

### What takes it

| Function | What is inside the lock |
|----------|-------------------------|
| `changeProfile`, `writeOwnProfile` | All of it, from reading to writing |
| `writeOwnItem`, `writeOwnPost`, `editOwnItem`, `removeOwnItem`, `removeOwnVersion`, `react`, `unreact` | All of it, except that `writeOwnPost` cleans its images first |
| `upgradeOwn` | All of it |
| `keepOwnBytes`, `ignoreKeyFile`, `createKeyFile` | All of it |
| `publish` | From `keepBytesOf` to the end of its commit, and not the push |

1. Never hold the lock while using the network. Adding a connection clones a
   repository, which can take a minute, so `connect` takes it only for
   `addOwnConnection`.
2. What `connect` checked before the clone can have changed since. So
   `addOwnConnection` checks again, inside the lock, that nobody in the
   profile has that public key or that folder name. It checks only the key
   today. `connect` gives either refusal as a `ConnectError`, and removes what
   it cloned.
3. A read takes no lock. Files are put in place whole, so a read sees the old
   one or the new one.
4. Cloning `me/` is not covered: there is no git directory to hold the lock
   yet. Neither is a change made by hand, or the connections directory.

### Writing a file whole

1. `src/own/write.ts` has `replaceFile(meDir, file, bytes)`. It writes to
   `.saving-<random>` in `meDir`, has the disk store it, and renames it into
   place. If anything fails it deletes what it made, and the old file is
   untouched. `upgradeOwn` does this already, so move the code from there.
2. The profile, `.gitignore`, images and an upgrade are written with it.
3. An item keeps its `wx` flag, because an item is never written over. If the
   write fails after the file was made, `writeOwnItem` deletes the file, and
   its directory when that is empty. Today a cut-off item stays and stops
   every publish. When the error is that the file was there before, it deletes
   nothing.
4. The key file keeps its `wx` flag and is not part of this.
5. A `.saving-` file that is left when a program is killed is harmless. A
   publish stages only the user's tree and `.gitignore`.

### What was tried

On a Mac with Node 26.14, five programs that each made ten changes at once
kept all 50. A program killed while it held the lock let go of it at once. A
folder on a network drive, or one that is synced between computers, may not
keep locks between two computers. Say so in the README and do not try to solve
it here.

## Steps

1. Write the tests for two changes at once and for a write cut short, and see
   them fail.
2. Add `replaceFile`, and use it.
3. Make `writeOwnItem` clean up after itself.
4. Add the lock, and take it in each function of the table.
5. Check the key and the folder name again in `addOwnConnection`.
6. Change the skills and the README.

## Tests

1. Two connections added at once are both in the profile: through the API,
   with two commands, and with one of each. The same for a new bio and a new
   connection.
2. Two people who would have the same folder name are added at once: one is
   added, the other is refused, and nothing is left of its clone.
3. Two edits of one post at once give versions 2 and 3.
4. Five programs make ten changes each, and all 50 are there.
5. A program is killed while it holds the lock: the next change works, with no
   wait.
6. A lock held for longer than the limit: the change is refused, with the
   message, and nothing is written. The test sets a short limit.
7. The server answers a read while a change waits for the lock.
8. `unreact`, an edit and a post with images do not wait for themselves.
9. A connection is added during a slow upgrade: it is there afterwards, and so
   is every upgraded file. Use the trial changeset.
10. A profile write is cut short, with `ulimit -f` in a process of its own:
    the old profile still verifies, and the next change works.
11. An item write is cut short the same way: no file is left, and a publish
    works. An item that was there before is not touched.
12. A connection is added while a push waits: it is saved before the push
    ends.
13. The lock file and a `.saving-` file are never in what a publish commits.

## Docs and skills

1. [commands](../../../.claude/skills/commands/SKILL.md): add `lock.ts` and
   `write.ts` at the top of the table of files, and say that the others may
   import them. Add the rules: a change takes the lock from before it reads
   until after it writes, never holds it over the network, and puts a file in
   place whole.
2. [connections](../../../.claude/skills/connections/SKILL.md): what was checked
   before a clone is checked again when the line is written.
3. [structure](../../../.claude/skills/structure/SKILL.md): where the lock is.
4. The README, where it describes the workspace: changes wait for each other,
   and the note on network drives.

## Done when

Adding two connections at once from two tabs keeps both, a profile write that
is cut short leaves the old profile, and `npm run check` passes.

## Result

The lock is `changing` in `src/own/lock.ts`, and `replaceFile` is in
`src/own/write.ts`. Every function in the table uses them, in `src/own/`.
`defineVerb` in `src/verbs/verb.ts` makes a wait that is too long a `Refused`.
Tests: `test/onechange.test.ts`, and one in `test/upgrade.test.ts`.

Differences from the plan:

1. `connect` no longer checks the public key and the folder name itself.
   `addOwnConnection` does it, with the same messages, for the profile as it is
   when the line is written. A second check just before it, of an older
   profile, could only be wrong.
2. `connection create` puts the connection it added last in its answer.
   The command and the "Added" dialog take the last one as the new one, and
   show its public key to check. With two added at once, the last line of the
   profile can be the other one, so the user could have checked the wrong key.
3. `me/` with no repository of its own has no lock, because there is no git
   directory to keep it in. Only setting up and tests meet this.
4. A program that is killed while it writes an item, and not only stopped by
   an error, can leave a cut-off item. The plan kept `wx` for items, and
   nothing is left to clean up after it. It can also leave an image that no
   post uses. Either stops a publish, so the list of what does has "Remove"
   beside them in the app. `removable` in the state of a publish says which,
   and the new verb `file remove` deletes such an image.
