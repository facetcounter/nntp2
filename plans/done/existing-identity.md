# Existing identity

## Goal

Someone sets up nntp2 on a second computer, or again on the same one, and
gets back a content repository that already holds their identity. The app and
the commands see that before they use the repository, say which identity is
in it, and ask: continue as that identity with its key file, or type another
handle and start a new one. Nobody can make a second identity in a repository
that already has one, and a key file that does not match the repository is
caught before anything is signed with it.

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

### Asking before the repository is used

`repository create` finds a repository of that name in the account. Today it
clones it into `me/` and says nothing. It asks first, while `me/` is still
free, so that another handle needs nothing undone.

1. It clones beside `me/`, as `initRepository` does, and looks at what is
   committed before it moves the clone into place. With no `<public key>/`
   tree it carries on as now: an empty repository is a good place to start.
2. With one tree, and a key file at `keyFile` whose public key is that
   tree's, it also carries on. That is someone who has already put their key
   back.
3. With one tree and no such key file, it deletes the clone, changes nothing
   and gives a `question`, as "The two ways in", rule 8, in the verbs skill
   says. The result also has `existing`: the repository as
   `<account>/<name>`, and the public key. `confirm: true` in the input
   continues as that identity: it clones into `me/`, and the next step is the
   key. A yes is for the key that was shown, so the input also has `shown`,
   that public key, and the verb asks again if the repository now holds
   another.
4. The app shows this in place of the form, on the first step:

   > There is already an identity at `<account>/<handle>-nntp2`.
   >
   > **Continue as this identity.** You need its key file, which is on the
   > computer you made it on, or in your backup. The next step says where to
   > copy it. [Continue]
   >
   > **Start a new identity.** Type another handle. People who follow the one
   > above will not follow the new one. [handle] [Make my repository]

   The public key is shown whole, because it is what tells one identity from
   another. The handle box starts empty, and a handle whose repository also
   holds an identity asks the same again. The key file lives in `me/` unless
   the user set another place, and `me/` has to be free for the clone, so the
   copy command is on the next step and not here.
5. The command asks at a terminal: `Continue as this identity?`. After a yes
   it clones, and prints the command that copies the key file in. After a no
   it says that nothing was changed, and to run `nntp2 repository create`
   with another name. `--yes` is the yes without a terminal. With no terminal
   and no `--yes`, it prints the question and exits with 1.
6. When a key file for another key is at `keyFile` already, which can be when
   it is kept outside `me/`, the second choice does not start a new identity:
   the new repository is for the key that is there. It then reads "Use the
   key on this computer", with that public key, in place of "Start a new
   identity".
7. `repository init` does not ask. Whoever gives an address chose that
   repository, and the key step says whose it is.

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

Someone gets here by continuing, above, or by `repository init`, or with a
clone made by hand.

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
2. `repository create` asks: `initRepository` looks before `moveInto`, and
   the verb takes `confirm` and `shown`, and gives `question` and `existing`.
   Then the command, with `--yes`.
3. `createKeyFile` and `identity create` refuse when `committedKey` is set.
   `identity show` and `SETUP` for both cases.
4. The question in `NoRepo` in `Profile.tsx`.
5. The key step in `Profile.tsx` with `committedKey`, and the step for
   `wrong-key`.
6. The docs.

## Tests

1. `test/repository.test.ts`: a clone holding one tree and no key file is
   `no-key` with `committedKey`. An empty clone has no `committedKey`. A key
   file for another key gives `wrong-key`. The right key file gives
   `no-profile` with no `committedKey` left over to confuse it, or the stage
   after it when the profile is committed.
2. `test/cli.test.ts`: `identity create` refuses in a clone that holds a
   tree, writes no key file, and names the key. `identity set` refuses at
   `wrong-key`.
3. `test/verbs.test.ts`, with the stand-in for `gh`: `repository create` of a
   name whose repository holds a tree gives the question and the key, and
   leaves no `me/` and no clone beside it. Another name then works at once.
   With `confirm` and `shown` it clones. With another key in `shown` it asks
   again. An empty repository, and one whose key file is in place, ask
   nothing. The command exits with 1 with no terminal and no `--yes`.
4. `app/web/Profile.test.tsx`: the question shows the repository, the key and
   both choices. "Continue" sends `confirm` and `shown`. Another handle sends
   the new name with neither.
5. `app/web/Profile.test.tsx`: with `committedKey`, the key step shows the
   key and the copy command, and no "Create a new identity". The `wrong-key`
   step shows both keys and "Check again".
6. `app/web/accessibility.test.tsx` gains `wrong-key` among the stages, and
   the question.

## Docs and skills

1. README, the setting-up steps in the app: the question on the first step,
   "No key" with a repository that
   holds an identity, and a new step for the wrong key. `identity create`,
   `identity show` and `repository create`, with `--yes`, in the command
   list, and `repository create` in `site/verbs.ts`.
2. Keys-and-encryption skill: a key is never made for a repository that
   belongs to another one.
3. App skill, if it lists the stages.

## Done when

1. In a checkout with no `me/`, someone types the handle `facetcounter-test`
   in the app, whose repository already holds that identity. The app says so
   and offers both choices. "Continue" leads to a key step that offers only
   to copy the key file in, and copying it moves on to the next stage. In
   another such checkout, another handle makes a new, empty repository.
2. A key file made elsewhere, put in the same `me/`, shows the wrong-key step.
3. `npm run check` passes.

## Result

Built as planned.

1. `src/own/repository.ts`: `ownStatus` gives `committedKey` and the stage
   `wrong-key`, through `otherOwner`. `initRepository` looks at the clone before
   it is moved into place, and throws `HoldsIdentity` when `repository create`
   has to ask.
2. `src/own/keyfile.ts`: `committedKeys`, and `createKeyFile` refuses for a
   repository that belongs to someone.
3. `src/verbs/`: `repository create` takes `confirm` and `shown`, and gives
   `question` and `existing`. `identityOf` refuses at `wrong-key`, so every verb
   that signs does. `repository test` treats `wrong-key` as `no-key`.
4. `src/cli.ts`: the question, `--yes`, and the next step for both cases.
5. `app/web/Profile.tsx`: `ExistingIdentity`, `CopyKey` and `WrongKey`.
6. The README, the walkthrough, `site/verbs.ts`, and the keys-and-encryption,
   app, verbs and commands skills.

Differences from the plan:

1. `SETUP` has no entry for `wrong-key`. Each of its entries is a command to
   run, and no command puts a key file in place. `keyProblem` in
   `src/verbs/verb.ts` says what to do instead, here and at `no-key`.
2. `existing` also has `keyHere`, the public key of the key file on this
   computer, which the question needs for "Use the key on this computer".
3. `committedKey` is set at `no-key` and `wrong-key`, and never at `no-profile`,
   where it could only be the user's own key.
4. `copyKey` moved from `app/web/commands.ts` to `src/shell.ts`, because the
   command line prints it too.
5. The wrong-key step shows no copy command. It would write over a key file that
   may be the only copy, so the step says to keep that file somewhere else first.
6. `--json` with `--yes` answers the question. A script could not say yes
   otherwise without calling the route.
