# Discard unpublished changes

## Goal

A user puts their content back to what they last published, in one step. Every
new post, reply and reaction that is not published goes, every edit is undone,
and everything they removed is back.

## Design

The profile publishes itself, as
[publish-first-profile](publish-first-profile.md) says, and nobody can
post before it is out. So there is always something published to go back to, and
the profile and the connections are not part of this, except when publishing
them failed, or after `repository upgrade`, which signs the profile with the
posts and leaves both to wait.

### What the user sees

1. "Discard all" is in the list that "2 changes not published" opens, and in
   the publish dialog, which has the same list. With nothing to discard it is
   not there. The command is `nntp2 repository discard [--yes]`.
2. It asks first, with every change and what becomes of it: "deleted",
   "goes back to what you published" or "comes back". Then: "This cannot be
   undone. What you never published exists nowhere else."
3. It discards everything or nothing. "Remove" beside a post, reply or reaction
   takes back that one, whether or not it was published.
4. There is no undo, and no copy is kept.
5. Text that is typed and not yet posted stays. It is not a change to the
   content.

### The verb

`repository discard` takes `confirm: true` and `shown`, as `repository publish`
does, and refuses when something else would be discarded by now. It holds the
lock that other changes wait for, and then:

1. If nothing is committed that is not pushed, it uses no network.
2. If something is, an earlier publish failed, and the push may have arrived
   all the same. It fetches the user's own branch, as that of any other is
   read, and looks:
   1. The host has the commits: they are published, and stay. Only what came
      after them is discarded.
   2. The host does not have them: they are discarded too.
   3. The host has commits that this computer does not: refuse. The user
      published from another computer, and has to bring this one up to date.
   4. The host cannot be reached: refuse, and discard nothing. "An earlier
      publish may have arrived. This needs the network to find out."
3. It moves the branch to the last published commit, and changes no file by
   that.
4. It puts `.gitignore` and everything in `<public key>/` back to what that
   commit has, and deletes the files in `<public key>/` that it does not have.

It touches nothing else in `me/`. It never runs `git clean` or
`git reset --hard`, which reach files outside the tree. The key file is never
read, moved or deleted, and at the end git must still ignore it, as every
change checks.

One that was cut short can be run again, and ends the same.

### Details

1. An image that only a discarded post used goes with it.
2. A broken file that stops a publish goes too, if it was never published. So
   this is also a way out of that.
3. When publishing a connection or a handle had failed, discarding takes that
   back as well, and the list says "your profile". The copy of a connection
   that is gone is deleted at the next fetch, and one that is back is copied
   again.
4. With "at once" under [when to publish](../ready/publish-modes.md), something waits
   only after a publish that failed. It works the same then.
5. Git may keep what was committed and not pushed in its own files for some
   weeks. The tool does not offer it, and the README says so, because someone
   may discard a thing to be rid of it.

### Left out

1. Undo.
2. Choosing which changes to discard.
3. Anything that is published already. Removing that is a change to publish.

## Steps

1. The function in `src/own/`, for changes that are not committed.
2. Commits that were not pushed, with the look at the host.
3. The verb and the command.
4. The button and its question.
5. The documents.

## Tests

1. A new post with an image, a reply, a reaction, an edit and a removal, each
   not published: afterwards every file in the tree has the bytes that are
   published, and nothing is listed as not published.
2. The key file, and a file of the user's outside the tree, are as they were.
3. After a failed push that did not arrive, the commit is discarded. After one
   that did arrive, it stays, and only what came later goes.
4. With the host out of reach and a commit not pushed, nothing changes. With
   nothing committed, it works with no network.
5. The host has a commit that this computer does not: refused.
6. Something written after the list was shown: refused, and nothing is lost.
7. Stopped after each step and run again, it ends the same.
8. The app asks first, names each change, and the focus goes somewhere sensible
   when the list is empty afterwards.

## Docs and skills

1. **README:** the command list, an item on `repository discard`, and "The
   local app".
2. **Skills:** commands, which says what may delete in `me/`, and app.
3. `docs/walkthrough.md`, where something is written and not published, and
   `site/verbs.ts`.

## Done when

1. Phil writes a post, edits another and removes a third, presses "Discard
   all", and sees what Brian sees.
2. `npm run check` passes.

## Result

Built as planned. `discard` is in `src/own/discard.ts`, and the look at the host
in `src/own/host.ts`, which `publish` uses too, as the issue
[removed-post-published](../../issues/fixed/removed-post-published.md) says. The
verb is `repositoryDiscard` in `src/verbs/repository.ts`. "Discard all" and its
question are in `app/web/Publish.tsx`. The tests are in `test/discard.test.ts`
and `app/web/Publish.test.tsx`.

What the plan did not say, or says otherwise:

1. `PublishState` has `discards`: each file, and whether it is deleted, goes
   back or comes back. The list of changes could not say it, because it has
   only a number for what is in commits that were not pushed.
2. Whether those arrived is not known when the question is asked. They are in a
   list of their own, which says that what did arrive stays.
3. A file in `<public key>/` that git ignores stays. It is in no list that the
   user saw, and the key file can be one.
4. The key file is read, for the public key, as every verb does. It is never
   changed, moved or deleted.
5. When what is published does not make git ignore the key file, the line is put
   back in `.gitignore`, and is then a change that waits.
6. It is refused until the profile has been published, as everything that
   changes what the user wrote is.
7. A publish and a discard wait for each other, with `sending` in
   `src/own/lock.ts`.

The walkthrough has a new scenario, 33. All of it was run against GitHub on
2026-12-16, and passed.
