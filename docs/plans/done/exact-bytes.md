# Exact bytes through git

## Goal

What a user signs is what every reader gets, whatever git on either machine
is set up to do. Today git can change the line endings in a signed file, and
the file then fails verification.

## Design

A signature covers the exact bytes of a file, as the
[format](../../format.md) says. Git can change those bytes on the way
in and on the way out:

1. `core.autocrlf` is usually `true` in Git for Windows, and some people set
   it on a Mac.
2. An attributes file, the user's own or a `.gitattributes` in the
   repository, can say `text`, `eol`, `ident`, `working-tree-encoding` or
   `filter`.

This breaks two things today:

1. **Reading.** A copy of a connection is checked out with other line
   endings, so every post and profile in it fails. With `core.autocrlf` set
   to `true`, 24 tests fail.
2. **Publishing.** A post whose text has Windows line endings, such as one
   piped in from a file, is committed with others. The author's own file
   still verifies, so nothing warns them, and it fails for every reader.

### The fix

Each clone the tools use has this line in its own `.git/info/attributes`:

```
* -text -filter -ident -working-tree-encoding
```

That file outranks every other attributes file and `core.autocrlf`. It
stays with the clone, so a `git` command the user runs there is safe too,
and it is never published. A trial of it passed every test with both kinds
of setting above turned on.

Do not use `-c core.autocrlf=false` instead. It does nothing about
attributes files, and 24 tests still fail when the user has one.

### New clones

`clone` in `src/git.ts` runs `git clone --no-checkout`, writes the line, and
then `git reset --hard`, unless the repository has no commits yet. The line
has to be there before the first file is written.

### Clones that are there already

`keepBytes(dir)` in `src/git.ts` finds the file with
`git rev-parse --git-path info/attributes`. If the line is there, it does
nothing. If not, it adds the line after whatever the file holds, deletes
git's index and runs `git reset`, which builds the index again and changes no
file. Without that, git trusts the sizes and times it noted before and does
not see that a file differs. It returns whether it added the line.

1. **A connection's copy.** `update` calls it before its
   `git reset --hard`, which then writes the right bytes. "Fetch" repairs
   every copy.
2. **The user's own `me/`.** It can hold work that is not published, so
   nothing resets it. `keepOwnBytes(meDir, publicKey)` in `src/store.ts`
   calls `keepBytes`, and when the line was new, looks at each file in
   `<public key>/` that differs from what is committed. If the file fails
   verification and the committed one verifies, it restores that one file.
   Every other file is left alone.
3. A file that was published with the wrong bytes now shows as changed in
   the publish bar, because the user's own copy is right. The next publish
   repairs it for everyone.

`keepOwnBytes` runs when the app's server starts, and first in each function
in `src/store.ts` that writes in `me/` or publishes. It does not run in a
`GET`, which only reads.

The `git clone` command that the app shows for cloning by hand needs no
change: the next of those calls repairs the clone.

## Steps

1. `src/git.ts`: `keepBytes`, and `clone` and `update` using it.
2. `src/store.ts`: `keepOwnBytes` and its callers. `app/server.ts`: call it
   at start, when there is a key and a `me/`.
3. Tests.

## Tests

In `test/bytes.test.ts`, with `GIT_CONFIG_GLOBAL` naming a file that sets
`core.autocrlf` to `true` and `core.attributesFile` to a file that holds
`* text=auto eol=crlf`:

1. `connect` and `pull` give a copy in which every file verifies.
2. A post whose text has `\r\n` is published, and verifies in a plain clone
   made with no settings at all.
3. A copy cloned without the line, with its files changed by git and an
   index more than a second newer than them, verifies after `pull`. The age
   matters: git looks again at files as new as its index, which would hide
   the fault.
4. The same for `me/`, with an unpublished post in it that is still there
   and unchanged after.
5. A post published with the wrong bytes shows as one change, and after a
   publish it verifies for a reader.
6. A `.gitattributes` inside a connection's repository changes nothing.
7. A line the user had in `.git/info/attributes` is kept.

Then run the whole suite once with that `GIT_CONFIG_GLOBAL`.

## Docs and skills

1. Format, under "Content repositories": git can change line endings, and a
   tool has to stop it. The author of another tool will meet the same fault.
2. Commands skill, "Where code goes": get a clone only through `clone`, and
   why.
3. Connections skill, rule 7: `update` also repairs a copy.

## Done when

`npm run check` passes with `GIT_CONFIG_GLOBAL` naming the file in "Tests",
and passes without it.

## Result

Built as planned, in `src/git.ts`, `src/store.ts` and `app/server.ts`, with
tests in `test/bytes.test.ts`. These parts differ from the plan or add to it.

1. `keepBytesOf(meDir, keyFile)` in `src/store.ts` does `keepOwnBytes` for
   the owner of the key file, and nothing when there is no key or no
   repository. The server calls it at start.
2. The plan calls `keepOwnBytes` only from the functions in `src/store.ts`.
   That is too late in places: a command or a route that reads the profile
   first stops at the profile git changed. So `connect` and `disconnect` in
   `src/connections.ts` call `keepOwnBytes`, and `nntp2 pull`,
   `nntp2 publish` and every `POST` route in `app/api.ts` call
   `keepBytesOf` before they read anything.
3. `createKeyFile` does not call it. A new identity has no files to repair,
   and once the line is there the files are not looked at again. For the same
   reason `init` on a clone made by hand adds the line only when there is a
   key.
4. `verifyBytes` in `src/tree.ts` verifies one file of any kind, images
   included, because an attributes file can make git change those too.
5. A `.gitignore` in `me/` that git had changed is left alone, as it is not
   signed, and can show as one change in the publish bar.

One case still needs the app to be started again: someone clones `me/` by
hand and copies in a key they already had while the app is running. The
page then reads a profile that fails, and a `GET` repairs nothing. Starting
the app again, or any command that changes or publishes, repairs it.

The fault was confirmed by taking out parts of the fix: without the new
index, or without the line in `clone` and `update`, the tests fail.
