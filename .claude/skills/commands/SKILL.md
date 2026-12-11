---
name: commands
description: Read this when you change `src/cli.ts`, `src/store.ts`, `src/connections.ts`, `src/tree.ts` or `src/git.ts`, or add a command to the `nntp2` tool.
---

# Commands

## Where code goes

1. `src/cli.ts` parses arguments, reads `config`, calls `src/store.ts`, and
   prints. Keep the work out of it, so the same steps can be tested and
   reused without a process. The local app calls the same functions.
2. `src/store.ts` sets up and reads and writes the user's own content
   repository: cloning it with `initRepository`, the key file, `ownStatus`,
   the profile and its `connection` lines, new items with `writeOwnItem`,
   reactions with `react` and `unreact`, and `publish`. `src/tree.ts` reads and verifies every file in one user's
   tree with `readTree`, and with `readTrees` the items in your tree and in
   each connection's tree, for the reader. `src/connections.ts`
   adds, reads and fetches the copies in the connections directory. All
   three take every path as an argument and never import `src/config.ts`.
   Tests then point them anywhere, and simulated users need nothing more
   than different paths.
3. `src/git.ts` is the only file that runs git. Pass it paths relative to
   the repository. Git resolves symlinks, and on macOS the temp directory is
   one, so absolute paths can look like they are outside the repository.
4. Git must never wait for input. `clone`, `update` and `push` set
   `GIT_TERMINAL_PROMPT=0` and SSH batch mode, so an unreachable connection
   fails at once with a message instead of hanging the server.
5. Put any shape that the local app's front end also needs in
   `src/views.ts`, as types only. The front end cannot load a file that
   imports Node modules, even for its types.
6. Only `src/cli.ts`, `src/store.ts`, `src/connections.ts`, `src/tree.ts` and
   `src/git.ts` use Node modules. The format code, and `src/feed.ts`, which
   builds the feed from items already read, must still run in a browser. See the
   [structure skill](../structure/SKILL.md).

## Connections

1. One connection's problem is a warning on that connection, never an
   exception. `refreshConnections` and `listConnections` always return
   every connection. See "Reading other people's content" in the
   [content skill](../content/SKILL.md).
2. Look up a connection's profile by the public key in your `connection`
   line. A copy with a valid profile for a different public key gets a
   warning, and its profile is not shown as your connection's.
3. The connections directory holds only what your profile lists. Name each
   copy with `dirName`. Report anything else as a stray, and never read,
   fetch or show content from a stray: nothing says whose it is.
4. Never delete a stray without the user asking. It may be something they
   put there by hand.
5. `connect` is the one place that adds a copy for a new connection. It
   clones into a directory whose name starts with `.incoming-`, writes the
   profile, and only then renames the copy to its real name. A dot name is
   never listed as a stray, so a half-made copy is never shown, and a copy
   always has a line in the profile before it has its name. On any failure
   it deletes the incoming copy and leaves the profile as it was.
6. `connect` never picks a name for the user. When the name `dirName` gives
   is taken by another connection or a stray, it fails and says to pass an
   alias. A name the tool made up would be shown as theirs in the reader.
7. Take the time of the last fetch from git's own files, `.git/FETCH_HEAD`
   or `.git`. Do not keep a record of fetches anywhere else. See "Content
   repositories outlive the tools" in the [structure skill](../structure/SKILL.md).

## Acting as a user

1. A command acts as whoever owns the content repository at `config.meDir`
   and the key file at `config.keyFile`. Do not add a "user" option. To act
   as someone else, set `NNTP2_ME_DIR`, as described under "Simulating
   several users" in the [README](../../../README.md).
2. A command writes content only under `config.meDir`. In
   `config.connectionsDir` it only clones, fetches and renames copies, and
   never creates, edits or commits a file inside one. See "The owner
   controls it" in the [content skill](../content/SKILL.md).

## Writing items

1. Never write over an item file. Write it with the `wx` flag. An edit is
   a new version, as "Changing the format" in the
   [structure skill](../structure/SKILL.md) says.
2. A user needs a profile before they write an item, so readers have a name
   to show.
3. Read the user's tree with `readTree` before writing anything that
   depends on what is there, as `react` does to skip an emoji the user
   already has on that content.

## Removing items

1. `react --remove` is the only command that deletes content. It goes
   through `removeOwnItem` in `src/store.ts`, which deletes one content
   id's directory inside the user's own tree and nothing outside it. Add
   any other removal the same way, never with a path built in `src/cli.ts`
   or `app/`.
2. After a removal, say: "Removed from your repository. If you had
   published it, copies may remain." That is `REMOVED` in `src/store.ts`.
   Never say the content is gone. See "Published is permanent" in the
   [content skill](../content/SKILL.md).

## Reading for the reader

1. `readTrees` reads a connection's items only from `<their public key>/`
   inside the copy named by `dirName`. Another tree in the same copy is
   not theirs to publish, and a stray is never read.
2. It drops problems without a word: a file that fails is missing. Listing
   problems is for `readTree`, which `publish` uses on your own tree.

## Writing the profile

1. Start from the profile on disk and change only what the user asked to
   change. Pass `others` back to `writeProfile`, so headers written by a
   newer tool survive. See "Changing the format" in the [structure skill](../structure/SKILL.md).
2. Set a new `updated` time on every write. Readers keep the newest profile
   they have seen, so an old time would hide the change.

## Publishing

1. Stage only `<public key>/` and `.gitignore`, by path. Never `git add -A`
   on the whole content repository: a stray file there, such as notes or a
   copied key, would be published, and publishing is permanent.
2. Call `checkKeyIgnored` and verify the whole tree with `readTree` before
   any commit. One problem in the tree stops the publish, and nothing is
   committed, so a broken or foreign file is never published.
3. Commit as the handle with the address `<public key>@nntp2.invalid`, set
   in git's author and committer variables. The user's own git name and
   email may be private, and the content repository is public. Identity is
   the public key.
4. Never pull, merge or force in a publish. A push that fails leaves the
   commit in place, and the message says to run `nntp2 publish` again.

## Messages and exit codes

1. Exit with `2` for a usage error and `1` for a failed command. Print the
   error to stderr as `nntp2 <command>: <message>`.
2. Say in the message what to do next, such as which command to run first.
3. A command that writes into the content repository and does not publish
   says that nothing is published until you run `nntp2 publish`.
4. `publish` shows the files it will publish and the warning from
   "Published is permanent" in the [content skill](../content/SKILL.md),
   then asks. Without `--yes` and with no terminal it exits with `2` and
   publishes nothing.
5. Never print the secret. `keygen` prints the public key and the key file's
   path, and nothing else about the key.

## Tests

1. Test commands in `test/cli.test.ts` by running `src/cli.ts` in a new
   process against a fresh git repository in a temp directory, with
   `NNTP2_ME_DIR` set. Never point a test at the real `me/`.
2. Stand in for a connection's GitHub repository with a bare repository in a
   temp directory. `publishedUser` in `test/helpers.ts` makes one with a
   signed profile already pushed.
