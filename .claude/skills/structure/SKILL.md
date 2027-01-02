---
name: structure
description: Read this when you decide where a file, a setting or a piece of state belongs, or when a change could break how someone already uses nntp2.
---

# Structure

## Alpha

nntp2 is in alpha.

1. Do not give up simplicity, ease of development or anything else for
   backward compatibility. Change or remove a command, a setting, a route, a
   default or a directory when that makes the code better. Do not add a
   fallback, an old name that still works or a warning period: each is code
   to keep and test for very few users.
2. When a change stops an existing setup from working, make the error say
   what to do.
3. The format of the content is the exception. A change to what is accepted
   can have a migration, which is a changeset, as the
   [changing-the-format skill](../changing-the-format/SKILL.md) says. Making
   them now tests the migration process before many people depend on it.
4. This is about compatibility, and never a reason to lose someone's key or
   content.

## Two kinds of repository

1. The code repository, `nntp2`, holds tools: the authoring commands and the
   reader. It holds nothing about any particular person.
2. A content repository holds one person's identity and content. Everything
   that is specific to you goes in yours. Everything specific to a connection is
   in theirs.
3. Most users never change the code repository. They install it, and work
   only in their content repository. Write the tools and their messages for
   that user.

## What goes where

1. Before adding a file or a setting, ask: "Would this be different for a
   different person?" If yes, it belongs in a content repository. If it
   would be the same for everyone, it belongs in the code repository.
2. These belong in the content repository: the profile, the handle, the
   connections, every item, and the private key file. The key file is in
   the working directory and is ignored by git. See
   the [keys-and-encryption skill](../keys-and-encryption/SKILL.md).
3. These belong in the code repository: source, tests, default
   configuration and documentation.
4. `config/default.json` holds only values that suit everyone, such as the
   directory names `me` and `connections`. Never put a public key, a handle,
   a repository URL or a connection in the code repository's configuration.
5. `config/local.json` is for facts about one machine, such as a different
   path. It is ignored by git. It is not a place for identity either.
6. `me/` and `connections/` sit inside the code repository's directory only
   as a convenient place for checkouts. The code repository ignores them.
7. `.update/` holds the packages of a new version until they are put in place.
   It is a cache: it can be deleted at any time, and each update empties it
   first.
8. The lock that changes to `me/` wait for is the file `nntp2-lock` in git's
   own directory for `me/`. It is empty, is never published, and says nothing
   about the content. The file `nntp2-sending` beside it is the one that
   publishes wait for. See "Changing it" in the
   [commands skill](../commands/SKILL.md).
9. What the app remembers about the user is in their private memory, the file
   `private-memory.txt` in their tree, sealed so that only they can open it:
   their preferences, the groups they stopped reading, when each connection
   was fetched, up to which fetch they opened each tab, when to publish, and the
   most bytes of an image in a private post. `src/own/memory.ts` is the one place that opens and changes it.
   It is the user's, and not of one computer. Add a part only with a plan: each
   version of the file is published for good, and a key that leaks opens them
   all. Never put a secret for someone else's service in it.
10. A choice that the app and the commands both follow is in the private memory, so
   that it holds on every computer of the user. When to publish and the most bytes of
   an image in a private post are in its part `publishing`, and only
   `src/own/choice.ts` reads and changes them. `src/own/memory.ts` takes over what git's settings
   had of them. What has to differ between computers, such as where the files go on
   a static host, is in git's own settings for `me/`, on the remote `origin`.
   That is never published, and a change needs no restart. Do not put either in
   `config/local.json`, which the tools only read. The browser keeps only a
   copy of the look, what was chosen before the user was set up, and a note
   that is about this computer alone, as the
   [front-end skill](../front-end/SKILL.md) says.
11. Whose place it is, when someone shares it, is the setting `nntp2-shared-by` on
   the remote, with the others of the place: their `connection` line, or empty when
   the code did not say. Its being there is what makes a place a shared one. It is
   never published, so a reader never learns it from us. Only `repository join` writes
   it, and `keepTarget` takes it out with the rest.
12. The host is the record of who publishes in a bucket that the user shares: the keys
   there, and the folders under `guests/`. The private memory keeps what the host listed last, with
   the time, only so that the app can show it before a sign-in. It can differ from what the host
   has, so never decide anything by it: `src/guests/` reads the host each time. A label is part of the name of the key at the host.
13. `me.connecting`, beside `me/`, names the buckets that `repository connect`
   made and did not finish with, so that connecting again makes no second one.
   It is beside `me/` because the first connection comes before there is one.
   `src/connect/tries.ts` reads and writes it. It holds no key, and it goes when
   the connection is done. `me.connecting.lock` beside it is a lock, and stays.

## Settings and secrets

1. Read every setting that is not a secret through the
   [`config`](https://www.npmjs.com/package/config) module, in
   `src/config.ts`: a path, a port, a branch, a limit. Give it a default in
   `config/default.json`, a name in
   `config/custom-environment-variables.json` if it can be set from the
   environment, and a row in the table under "Configuration" in the
   [README](../../../README.md). One place then says what can be set and
   what it is when nobody sets it.
   A setting that only the server or a script uses is a function there, not a
   field of `Config`, so that a bad value does not stop every command. A
   shell script asks `src/config.ts` for it, as `scripts/sim.sh` does.
2. Do not read `process.env` for a setting anywhere else. A setting read
   that way has no default anyone can find and is in no table.
3. Never put a secret in `config/`, in `default.json` or in `local.json`.
   The `config` module will print and merge whatever it holds, and
   `default.json` is committed.
4. The user's secret stays in the key file, as the
   [keys-and-encryption skill](../keys-and-encryption/SKILL.md) says, and
   nowhere else.
5. Any other secret that the user gives, such as a GitHub token, goes in `.env` at the root of
   the code repository, which git ignores. Make sure that `SECRETS` in
   `src/config.ts` matches its name, and add it to `.env.example` with a
   short comment and no value. `loadSecrets` puts it in `process.env`. Do not add it to `Config`, which
   gets printed and passed around.
   A key that nntp2 makes for itself goes in no `.env`: the one for hosting guests at Backblaze is in
   `backblaze.json` in `hosting.dir`, in the home directory, because it belongs to the user of the
   computer and not to a checkout. Only `src/guests/kept.ts` reads and writes it. Never fall back to the home
   directory when `hostingDir` is missing, and give each test a folder of its own, or
   it reaches the user's real account.
   A setting whose default is in the home directory takes a folder beside `me.dir` instead when `me.dir` is not
   the default, as `hostingDirFor` in `src/config.ts` does. A worktree's `config/local.json` names a
   simulated user by `me.dir` and little else, and one written before the setting came cannot name it.
6. Only `src/dotenv.ts` writes `.env`, for `sign-in set` in
   `src/verbs/signin.ts` and `keepKey` in `src/verbs/connect.ts`. Decide what
   goes in it from the values that `changeEnvFile` hands over, and not from
   `process.env`: another program can have changed the file since. It changes the lines it is given and no other byte,
   and puts the file in place whole. A new kind of sign-in is one more shape of
   `SignInRequest` there, with its lines in `linesOf`, `partsOf` and
   `SIGN_IN_LINE`, their names in `linesFor` in `src/destination.ts`, and its
   place in `signInsOf`. A place names the key it uses, and `keyOf` in
   `src/signins.ts` finds it: in `.env`, or for `aws-profile:<profile>` in
   `~/.aws/credentials`, which is read each time and copied nowhere. `.env.lock` beside the file is the lock, and holds nothing from it. The
   new text is written in the folder `.env.nntp2-new` beside it, which has a
   `.gitignore` of its own. When `.env` is a symbolic link, both are beside the
   file it leads to, in a folder whose repository may ignore neither name.

## Content repositories outlive the tools

A user can upgrade the code repository, switch to another version, or use a
different tool altogether, and their content repository keeps working.

1. The file format is the contract. It is defined in
   [docs/format.md](../../../docs/format.md). Code follows the format, never the
   reverse.
2. A content repository must be complete by itself. Do not make it depend on
   a file, a setting or a version of the code repository.
3. Keep no state about content outside content repositories. Anything the
   tools store elsewhere must be a cache that can be deleted and rebuilt
   from the content repositories alone. What cannot be rebuilt and is for the
   user alone goes in their private memory. `.brought/` in the connections
   directory, which says what of each copy was noted there already, is such a
   cache: without it, a fetch is compared with the copy as it was. Never let a cache or an index
   hold the words of a private item in the clear. Search keeps nothing for that
   reason.
4. Derived files in a content repository, such as `index.json`, must be
   rebuildable from the signed files. The next publish rebuilds one that is
   missing or stale.
5. Do not write tool-specific files into a content repository. If a tool
   needs to remember something about a person, it is either part of the
   format, and goes in `docs/format.md`, or it is a cache.
