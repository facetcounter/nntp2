# Existing identity

## Goal

Someone sets up nntp2 on a second computer, or again on the same one, and
gets back a content repository that already holds their identity. The app and
`nntp2 identity create` see that, say which key the repository belongs to,
and offer only one way on: copy that key file in. Nobody can make a second
identity in a repository that already has one, and a key file that does not
match the repository is caught before anything is signed with it.

## Design

### What goes wrong now

`repository create` uses a repository of that name if the account has one, so
that it "also sets up another computer" (README, `repository create`). The
clone then holds one `<public key>/` tree. With no key file, `ownStatus` in
`src/own/repository.ts` gives the stage `no-key` without looking at what was
cloned, and the key step, `NoKey` in `app/web/Profile.tsx`, offers "Create a
new identity" and "I already have a key" as equals. Making a new key there
leads to a repository with two users, which nobody can connect to. The
warning `otherProfiles` comes only after the new key has a profile of its
own, which is too late. This was seen on Windows while testing the `windows`
plan, and happens the same way on every system.

### The key the repository belongs to

1. `Status` gets `committedKey`: the public key whose `<public key>/` tree is
   committed in `me/`, read with `committedTopLevel`. It is set when there
   is exactly one such tree, at the stages `no-key` and `no-profile`. A tree
   counts whether or not its `profile.txt` is valid, because the folder alone
   says whose repository it is.
2. With more than one tree, `repository init` already refused it, so only a
   repository cloned by hand can get here. `committedKey` is not set, and
   `identity create` still refuses, because any committed tree means the
   repository is someone's. The message says the repository holds more than
   one user and is not a content repository, as `repository init` says.

### No key

1. When `committedKey` is set, the key step does not offer "Create a new
   identity". It says that this repository already holds the identity
   `<committedKey>`, shown whole, and that its key file is on the computer it
   was made on, or in the user's backup. Then the `copyKey` command for the
   user's shell, and "Check again".
2. `nntp2 identity create` refuses with the same news: the repository belongs
   to `<committedKey>`, copy its key file to `<key file>`. It refuses in
   `createKeyFile` itself, when any `<public key>/` tree is committed, so
   every caller is covered and no key file is written.
3. `identity show`, at `no-key`, prints the key the repository belongs to,
   and the next step is to copy the key file, not `identity create`.

### The wrong key

1. When the key file is there, the stage is `no-profile`, and
   `committedKey` is another key, the key file is not this repository's.
   `ownStatus` gives a new stage, `wrong-key`, in place of `no-profile`,
   with `publicKey` and `committedKey` both set.
2. The app shows a step that says so, gives both keys, and says to put the
   right key file in place of this one and press "Check again". It does not
   delete the key file: it may be the only copy of a key used somewhere else.
3. `identity set` and every command that signs refuse at `wrong-key`, as
   they do at `no-key`, by the stage. `SETUP` in `src/verbs/verb.ts` gets
   the step's text.

### Not in this plan

A user who lost the key a repository belongs to, and wants a new identity in
it, has to remove the old tree first. That is the work of `removeProfiles`
and of moving, not of setting up. The message for `identity create` says to
make a new repository with another name instead.

## Steps

1. `committedKey` in `ownStatus` and `Status`, and `wrong-key` in `Stage`.
2. `createKeyFile` and `identity create` refuse when `committedKey` is set.
   `identity show` and `SETUP` for both cases.
3. The key step in `Profile.tsx` with `committedKey`, and the step for
   `wrong-key`.
4. The docs.

## Tests

1. `test/repository.test.ts`: a clone holding one tree and no key file is
   `no-key` with `committedKey`. An empty clone has no `committedKey`. A key
   file for another key gives `wrong-key`. The right key file gives
   `no-profile` with no `committedKey` left over to confuse it, or the stage
   after it when the profile is committed.
2. `test/cli.test.ts`: `identity create` refuses in a clone that holds a
   tree, writes no key file, and names the key. `identity set` refuses at
   `wrong-key`.
3. `app/web/Profile.test.tsx`: with `committedKey`, the key step shows the
   key and the copy command, and no "Create a new identity". The `wrong-key`
   step shows both keys and "Check again".
4. `app/web/accessibility.test.tsx` gains `wrong-key` among the stages.

## Docs and skills

1. README, the setting-up steps in the app: "No key" with a repository that
   holds an identity, and a new step for the wrong key. `identity create`,
   `identity show` and `repository create` in the command list.
2. Keys-and-encryption skill: a key is never made for a repository that
   belongs to another one.
3. App skill, if it lists the stages.

## Done when

1. In a checkout with no `me/`, `nntp2 repository create
   facetcounter-test-nntp2` clones the repository that already holds the
   `facetcounter-test` identity. The app's key step names that key and offers
   only to copy it in. Copying in the key file moves on to the next stage.
2. A key file made elsewhere, put in the same `me/`, shows the wrong-key step.
3. `npm run check` passes.
