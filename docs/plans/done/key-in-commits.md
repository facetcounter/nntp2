# Keep the key out of every commit that is pushed

## Goal

A publish never sends the user's private key, even when the key is in an
earlier commit and has been removed since. The user is told how to take it out
without losing a post, and is told plainly if it is too late.

## Design

`checkKeyIgnored` in `src/own/keyfile.ts` asks whether git ignores the key
file and whether it tracks it now. A push sends commits, and each commit keeps
what it held. Someone who commits the key by hand is told to run
`git rm --cached`. After that nothing is tracked, the publish goes ahead, and
the key goes with the older commit. Committing the removal does not help.

### The check

1. `src/git.ts` gets a function that says whether a range of commits holds
   any of some contents, or a file at a path. It lists the objects with
   `git rev-list --objects` and compares their names with those that
   `git hash-object --stdin --no-filters` gives for the contents. The contents
   go in on standard input, because other programs can read a command's
   arguments.
2. The contents are the key file as it is, and the secret with no line ending,
   with `\n` and with `\r\n`. So a key that was renamed, or that is kept
   outside the content repository now, is found too. The path is the key
   file's, when that is inside the content repository: it finds an older key
   that was there.
3. The list of objects can be long. Read it as it arrives, and not through
   `spawnSync`, whose limit of 1 MB stops a large repository.
4. The range is the one that `unpushed` counts: `@{upstream}..HEAD`, or with
   no upstream `HEAD --not --remotes=origin`. Both functions take it from one
   place, so they cannot come to differ.
5. If git fails, the check throws. It never takes a failure for "not there".

This finds a file that is the key. It does not find the secret pasted into a
longer file.

### Where it runs

1. `publishState` adds what it finds to `problems`, so `repository changes`,
   the "Publish" dialog and `repository publish` all show it, and a publish
   commits nothing.
2. `publish` checks once more after its own commit, and pushes the commit that
   it checked, by its hash, and not whatever `HEAD` is by then. `push` still
   sets the upstream.

The tool refuses and explains. It does not rewrite the commits, because they
can hold work that the user committed by hand.

### What it says

The messages never hold the secret. Each gives the commands with the real path
of `me/`, quoted for a shell and joined with `&&`, so that nothing runs in
another directory when `cd` fails.

| State | Message | Commands |
|-------|---------|----------|
| An unpushed commit holds the key, and there is an upstream | A commit that is not published yet holds your private key. These commands undo the commits that are not published. Your files stay as they are. | `cd <me> && git reset '@{upstream}'` |
| The same, with no upstream | The same | `cd <me> && git update-ref -d HEAD && git rm -r --quiet --cached .` |
| Git tracks the key file, and no commit holds it | Git tracks your key file | `cd <me> && git rm --cached <key file>` |
| What was already pushed holds the key | Your private key has been published. Anyone can have a copy and sign as you, and removing it from the repository does not change that. Make a new identity, and tell the people who follow you. | none |

1. The first three are problems and stop the publish. They take the place of
   the advice that `checkKeyIgnored` gives now.
2. The last is a warning. Stopping the publish would protect nothing, and the
   user may need it to tell people. It looks at the upstream, or at
   `--remotes=origin` with no upstream, as last fetched or pushed.
3. The commands were tried on repositories on disk, for a key that was
   committed, renamed, renamed back and removed. The key file and the posts
   stayed, and the next publish did not send the key. A key that had been
   renamed and not renamed back stays in the directory under its other name,
   and is not in what a publish commits.

## Steps

1. Write the tests below that start from a leaked key, and see them fail.
2. Take the range out of `unpushed`, and add the function that searches it.
3. Use it in `publishState` and in `publish`, and push by hash.
4. Change the messages.
5. Change the skill and the README.

## Tests

Each uses made-up identities and a bare repository on disk. After each
refusal, no object in the bare repository is the key.

1. The key is committed, then `git rm --cached` is run: publishing refuses.
   The same when the removal is committed as well.
2. Both of these before the first publish, and after one.
3. The key is committed under another name, and with the key file outside the
   content repository.
4. The key is committed without its line ending.
5. An older key was committed at the key file's path, and another is there
   now.
6. After each message, run the commands it gives, in a directory with a space
   and a quotation mark in its name. The key file has the same bytes, every
   post is there, the next publish succeeds, and the key is not in the bare
   repository.
7. The key is committed between the first check and the push: it is not sent.
8. The key is already in the upstream: the state has the warning, and a
   publish still works.
9. More than 1 MB of object names is searched to the end.
10. Git fails while it searches: the publish stops.
11. No message holds the secret.
12. A user who never committed the key publishes as before.

## Docs and skills

1. [keys-and-encryption](../../../.claude/skills/keys-and-encryption/SKILL.md),
   "The secret", rule 3: check the commits that a push sends, and not only
   what git tracks now.
2. [commands](../../../.claude/skills/commands/SKILL.md), if it says what a
   publish checks.
3. The README, where it says what stops a publish.

## Done when

Committing the key, running `git rm --cached` and publishing is refused, the
commands in the message put it right, and `npm run check` passes.

## Result

`keyState` and `keyInUnpushed` in `src/own/keyfile.ts` make the check,
`src/own/publish.ts` runs it, and `src/git.ts` lists the files of the commits
and pushes by hash. Tests: `test/keyincommits.test.ts`.

Differences from the plan:

1. The search uses `unpushedFiles`, which was added after the plan was
   written, and not `git rev-list --objects`. That command names each file
   once, under one path, so it misses an older key that was at the key file's
   path and was renamed. The output is read whole, with a limit of 1 GB, and
   more than that stops the publish.
2. The names of the contents are worked out in Node and not by
   `git hash-object`. The secret is given to no other program, and the app
   asks for this state often.
3. The command resets to the newest commit that both sides have, and not to
   `@{upstream}`. The upstream can have commits from another computer. After a
   reset to it, their files would look removed, and the next publish would
   remove them. With no upstream, a branch that `origin` has is kept too.
4. With nothing published, the command is `git read-tree --empty` and not
   `git rm -r --cached .`, which fails when nothing is tracked, or when a file
   changed after it was committed.
5. The warning is only about the key in use now, and not an older one at its
   path. It asks for a new identity, so it has to stop when there is one.
6. A key that is published and still tracked gives the warning alone.
