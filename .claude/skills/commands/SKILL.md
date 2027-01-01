---
name: commands
description: Read this when you change `src/cli.ts`, `src/own/`, `src/tree.ts`, `src/update.ts` or `src/git.ts`, or how the `nntp2` tool writes, publishes or removes content.
---

# Commands

What a command is called, what it takes and how it prints are in the
[verbs skill](../verbs/SKILL.md). This is about the code under the verbs.

## Where code goes

1. `src/verbs/` decides what each verb does, by calling the files below.
   `src/cli.ts` reads `config` and arguments, calls a verb, and prints. The
   local app calls the same verbs.
2. `src/own/` sets up, reads and writes the user's own content repository,
   with the files under "The user's own content" below. `src/tree.ts` reads and verifies every file in one user's
   tree with `readTree`, and with `readTrees` the items in your tree and in
   each connection's tree, for the reader. `src/connections.ts`
   adds, reads and fetches the copies in the connections directory. All
   three take every path as an argument and never import `src/config.ts`.
   Tests then point them anywhere, and simulated users need nothing more
   than different paths.
3. `src/hosts/` holds the git hosts that can make the user's repository. Each
   is a `GitHost`, from `src/hosts/host.ts`: the account that is signed in,
   finding a repository and making one. `repository create` takes them from
   `MAKERS` in `src/hosts/hosts.ts`, by the host's name, and names the host
   in its messages with `name`. `src/hosts/forgejo.ts` is Codeberg, through
   Forgejo's API: it signs in with the host's token alone, asks over HTTPS
   alone, with `httpsOnly`, and follows no redirect, which would give the
   token to another address. Its tests run against a small server, in
   `test/forgejo.test.ts`, and nothing turns the check for HTTPS off.
   `src/hosts/github.ts` is the only file that runs `gh` or calls GitHub's API. It
   uses `gh` only to make the user's repository. It lists an account's and tests
   whether GitHub answers through the API, with no sign-in. Everything else
   works with any git host, so do not build on GitHub anywhere else. The
   exceptions are `src/githubaddress.ts`, which knows GitHub's addresses, and
   `src/git.ts`, where `anonymousEnv` reads an SSH address on GitHub over HTTPS
   and `quietEnv`, which gives `NNTP2_GITHUB_TOKEN` to github.com. A test never reaches GitHub: put a
   stand-in for `gh` on `PATH`, as `withGitHub` in `test/verbs.test.ts` does.
   `computer` in `test/reading.test.ts` mocks `fetch`, and serves local
   repositories at addresses on GitHub.
4. `src/git.ts` is the only file that runs git. Never give it the address of a
   static host: look with `isStatic` in `src/staticaddress.ts` first. Pass it paths relative to
   the repository, with `/` on Windows too. Start every run with
   `LONG_PATHS`, or git on Windows stops at 260 characters. Git resolves symlinks, and on macOS the temp directory is
   one, so absolute paths can look like they are outside the repository.
5. Make a clone to keep only with `clone` in `src/git.ts`. It runs `keepBytes`
   before git writes any file, so git never changes the bytes a signature
   covers, whatever the user's settings say. Do not pass
   `-c core.autocrlf=false` instead: it does nothing about attributes
   files.
   Clone beside the place where the clone will be, and rename it into place
   when all of it is there and checked, as `initRepository` does. Rename a
   folder with `moveDirectory` in `src/files.ts`, and delete one with
   `maxRetries`: Windows refuses while a virus scanner has a file in it open. Never clean
   up by deleting `me/`: the user can make a key there while a clone runs.
6. A function that changes the user's content repository calls
   `keepOwnBytes` before it reads the tree. It repairs a `me/` that the user
   cloned by hand. Every verb that changes something calls `keepBytesOf`
   first, through `defineVerb`, or the files git changed stop it when it
   reads the profile. A verb that only reads calls neither. The app's server
   also calls `keepBytesOf` when it starts, and the command
   `repository publish` before it shows what it will publish.
7. `keepOwnBytes` restores a file only when it fails verification and the
   committed one verifies. Anything else may be work that is not published,
   so never reset `me/`. The one exception is `discard`, as "Commits that were
   not pushed" below says. A file that gives `NewerFormat` is one that a newer
   nntp2 upgraded, and putting back the committed one would undo that.
   The file `nntp2-repairing` in git's own directory is there from before the
   repair changes anything until all of it is done, so one that was stopped is
   done again. Do not take the line in `info/attributes` as proof of a repair.
8. Git must never ask for anything. Run it with `NEVER_ASK` in `src/git.ts`,
   as `git` and `quietEnv` do. A stranger chooses a connection's host, and
   what the user types would go there. It turns off the terminal, the
   programs that editors set up to ask, and the window of Git Credential
   Manager. `quietEnv` adds SSH batch mode, to the user's own
   `core.sshCommand` when they have one. An unreachable connection then
   also fails at once with a message instead of hanging the server.
9. Read with `readFrom` in `src/git.ts`, which has no sign-in, and use
   `quietEnv`, which has the token and the sign-in that git has, only to change
   the user's own repository, or to ask whether it may, as `pushProblem` does.
   A push goes one way, and nothing tries a second.
   `fetchMain` reads this code and no content. It has the sign-in that git has,
   because a fork can be private, and never the token.
10. Keep the two addresses of `me/` apart. `remote.origin.url` is the one that
   people read, and `remote.origin.pushurl` is there only when this computer
   pushes to another. Take both from `ownAddresses` in `src/githubaddress.ts`.
   Give people only what `publicAddress` makes of the first, as `location` in
   `Status`: the other can need a key, and an address typed by hand can hold a
   password. Read them with `remoteUrl` and `pushUrl`, and not with
   `git remote get-url`, which applies the user's own `insteadOf` rules.
11. Give git a secret only through the environment, as `quietEnv` does with
   each token. A token goes to its own host alone: `NNTP2_GITHUB_TOKEN` to
   github.com, and each in `NNTP2_HOST_TOKENS` to the host named with it, with
   a credential helper for that host and nothing for a host whose name ends
   or begins the same. `withoutToken` takes all of them out for reading. Never put one in a URL, an argument or git's
   configuration files: git prints URLs in its errors, and other programs
   can read the rest.
12. Put any shape that the local app's front end also needs in
   `src/views.ts`, as types only. The front end cannot load a file that
   imports Node modules, even for its types.
13. `src/update.ts` brings this copy of the code up to date. It takes the root
   of the checkout as an argument and never imports `src/config.ts`, and it
   never reads or writes the user's content. A test points it at a temp clone
   from `codeFrom` or `ownCode` in `test/helpers.ts`. Never run
   `app update` on the checkout that the tests are in: it would change the code
   under them.
14. An update only moves `main` forward, with `fastForward` in `src/git.ts`.
   Never make it merge, rebase, reset, stash or switch branch, and never let it
   write over a file that git does not track. Someone may be working in the
   checkout, and an update that can only go forward cannot lose what they did.
   Anything else is a reason in `blocked`, with what to do about it.
   Windows is one: it cannot put a new program in place of the one that runs,
   and can refuse to move packages that are in use. The app shows the commands
   there instead.
15. Do all of an update that can fail for an ordinary reason in
   `prepareUpdate`, which changes nothing that runs. `applyUpdate` puts the
   packages in place before it moves the commit, and puts the old ones back if
   that fails, so that one cut short is still on offer.
16. Give every run of git that does not block a `Patience` in `src/git.ts`.
   Getting a whole repository has `TRANSFER`, which stops after two minutes in
   which nothing came, and needs `--progress` for that. Keep its limit on the
   whole time too: a stranger's host could otherwise hold up every fetch by
   sending a little at a time. A push prints nothing while it sends over
   HTTPS, so it has `LONG`, and curl and SSH notice a host that has gone.
17. Give git a list of paths on standard input, NUL between them, and read
   long output with `gitOn`. An upgrade changes every file at once, and the
   arguments of a program hold only some thousands of paths.
18. Only `src/cli.ts`, `src/verbs/`, `src/own/`, `src/files.ts`, `src/connections.ts`, `src/copies.ts`, `src/fetchfile.ts`,
   `src/staticcopy.ts`, `src/targets/directory.ts`, `src/targets/s3.ts`, `src/targets/sftp.ts`, `src/deploys/`, `src/ghosts.ts`,
   `src/groups.ts`, `src/since.ts`, `src/tree.ts`,
   `src/troubleshoot.ts`, `src/update.ts`, `src/hosts/` and `src/git.ts` use Node modules. The format code, `src/feed.ts`, which
   builds the feed from items already read, and `src/search.ts`, which searches
   that feed, must still run in a browser. See the
   [structure skill](../structure/SKILL.md).
19. Each run of git costs about 30 ms to start, and most block the whole
   process, so look at the disk where it says the same thing. `isRepository`
   looks for `.git` in the directory itself. `ownGitFile` gives where nntp2's
   own files, `nntp2-lock`, `nntp2-repairing` and `nntp2-sending`, go, and
   `keepBytes` finds `info/attributes` through `commondir`, as git does. Ask
   git, with `gitPath` or a command, for anything else in its directory: git
   decides what a worktree shares, and settings can move its files.
20. Ask git the question that matters and read its failure, in place of first
   asking whether it can be asked. `unpushedCommits`, `unsentCommits` and
   `inUnsent` run `rev-list` or `log` on `HEAD` straight away, and `orNone`
   turns git's message about a missing `HEAD` into "none", and throws any
   other. Run a git whose message is read with `IN_ENGLISH`: git speaks the
   user's language, and a message that is not matched is thrown. `originOf`
   gives the upstream and every branch of `origin` from one `for-each-ref`.
   Do not keep git's answers from one question to the next: one that is
   stale could make a publish send the wrong thing.
21. Run another program, such as `sftp` in `src/targets/sftp.ts`, with fixed
   options and checked arguments. Give it no option from a setting: the
   options are in `sftpArguments`, and the user's settings come after `--`.
   Check every setting and path with a plain function first, as `sftpHost`,
   `sftpUser` and `sftpPath` in `src/targets/target.ts` do, and refuse what
   does not pass, in place of escaping it. A setting that starts with `-`
   would be read as an option, and `ProxyCommand` runs anything. Make it ask
   for nothing, with `BatchMode=yes`, and never accept a key it does not know.
   Give it only files of its own to send, in a folder it makes, so that no
   setting can send `me/`.

## The user's own content

| File in `src/own/` | What it holds |
|--------------------|---------------|
| `lock.ts`          | `changing`, which lets one change finish before the next begins, and `sending`, which does that for publishes |
| `write.ts`         | `replaceFile`, which puts a file in place whole |
| `keyfile.ts`       | `createKeyFile`, `loadKeyFile`, `committedKeys`, which says whose repository it is, and keeping the key file out of git |
| `bytes.ts`         | `keepOwnBytes`, `keepBytesOf` |
| `profile.ts`       | The profile and its `connection` lines |
| `repository.ts`    | `initRepository`, `claimDir`, `ownStatus` |
| `items.ts`         | `writeOwnItem`, `writeOwnPost`, `writeOwnPhoto`, edits, removals, reactions, acknowledgements, trust marks |
| `upgrade.ts`       | `upgradeOwn` |
| `host.ts`          | `afterSent`, which asks what the host has, and `sentOf` |
| `place.ts`         | Where the user publishes, and the old place while they move |
| `target.ts`        | `keepTarget`, `targetSettings`, `openTarget`: where the files go on a static host |
| `upload.ts`        | `upload`, and `uploadedCommit`, which asks the target what arrived |
| `site.ts`          | `replaceSite` and `siteReader`, for a host that takes a whole site at once |
| `newsite.ts`       | `connectSite`: finding the site to publish to, or making it |
| `targettest.ts`    | `checkTarget`: `repository test` for a static host |
| `publish.ts`       | `publishState`, `publish`, `publishProfile`, `publishMemory` |
| `discard.ts`       | `discard` |
| `move.ts`          | `moveRepository`, `finishMove` |
| `places/`          | A place of each kind, `git.ts` and `files.ts`, and `placeOf` in `kind.ts`, as the [moving skill](../moving/SKILL.md) says |
| `memory.ts`        | The user's private memory: `readOwnMemory`, `changeOwnMemory`, `sealForPublish`, and `pullCommands` |
| `choice.ts`        | `choicesOf`, `ownChoices`, `setChoices`, `startAtOnce`: when the user publishes, and the largest image in a private post, in the memory. Whatever is unclear is "on-demand", so that nobody from before `startAtOnce` is switched |
| `stopped.ts`       | `stoppedGroups` and `setStopped`, the groups the user does not read, which are in the memory |

1. `lock.ts` and `write.ts` import nothing from `src/own/`, and every other
   file may import them. `keyfile.ts`, `bytes.ts` and `profile.ts` each import
   only from those above them in the table, `choice.ts` only from `keyfile.ts` and `memory.ts`, `target.ts` and `site.ts` from none, `newsite.ts` only from `target.ts`, `upload.ts` only from
   `target.ts` and `site.ts`, `targettest.ts` only from those two, `host.ts` only from `lock.ts` and `upload.ts`, and
   `places/` only from `target.ts` and `upload.ts`, and
   `place.ts` only from `lock.ts`, `write.ts`, `profile.ts` and `places/`.
   The others import from those and never from each other, so there is no
   loop. The exceptions are `discard.ts`, which imports from `publish.ts`:
   both go by the same list and the same `hash`, and `publish.ts` and `move.ts`,
   which import from `place.ts`, and `move.ts` from `places/` and `target.ts` too.
2. Import a function from the file it is in. Do not add an `index.ts` that
   passes everything on: the imports then no longer say what a file depends
   on.
3. Use `exists` from `src/files.ts` here. It throws when a file is there and
   cannot be read. The one in `src/connections.ts` gives false for any error,
   so that one connection's problem never stops the rest.

## Changing it

1. Run every change to `me/` in `changing`, from before it reads what it
   depends on until after it writes. Two changes that overlap otherwise both
   start from the same profile, and the second to write undoes the first while
   both say that they worked. A change inside a change goes straight through,
   so take the lock in each function that needs it, also when its callers do.
2. Never use the network inside `changing`, and do slow work that reads
   nothing from `me/` before it, as `writeOwnPost` does with its images. Every
   other change waits, and gives up after 10 seconds. `publish` lets go before
   it pushes, and `connect` takes the lock only after its clone.
3. Check again, inside `changing`, whatever was read before it and decides
   what is written. It can have changed while this change waited. For a post,
   give `writeOwnPost` that check as `again`, as `event create` does.
4. A read takes no lock, and a `GET` must never wait for one. So put a file in
   place whole, with `replaceFile`: whoever reads meanwhile gets the old one or
   the new one, and a full disk leaves the old one. Never call `fs.writeFile`
   on a file that is there already: it empties the file first.
5. A new item and the key file are written with the `wx` flag and not with
   `replaceFile`, which would write over one that is there. `writeOwnItem`
   deletes an item that it could not finish, because one that is cut off stops
   every publish.
6. Never open the lock file in any other way, not even to read it. When a
   program closes a file, the operating system can drop every lock that the
   program has on it.
7. `Busy` says that a change waited too long. `defineVerb` makes it a
   `Refused`, so a verb does nothing about it.

## Acting as a user

1. A command acts as whoever owns the content repository at `config.meDir`
   and the key file at `config.keyFile`. Do not add a "user" option. To act
   as someone else, set `NNTP2_ME_DIR`, as described under "Simulating
   several users" in the [README](../../../README.md).
2. A command writes content only under `config.meDir`. In
   `config.connectionsDir` it only clones, fetches, resets, renames and,
   for `connection remove`, deletes whole copies. It never creates, edits or
   commits a file inside one. See "The owner controls it" in the
   [content skill](../content/SKILL.md) and the
   [connections skill](../connections/SKILL.md).
3. A command is a process of its own, and knows nothing of what a check or a
   lookup of ghosts found in another. So `reply create` and `reaction create`
   refuse a ghost's reply that the app can answer.

## Writing items

1. Never write over an item file. Write it with the `wx` flag. An edit is
   a new version, as the
   [changing-the-format skill](../changing-the-format/SKILL.md) says. Only `upgradeOwn` may
   write over one, to sign the same content again in a newer format. It makes
   and reads back every file before it writes the first, so a fault in a
   changeset leaves the tree as it was.
2. A user needs a profile before they write an item, so readers have a name
   to show.
3. Number a new version with `nextVersion` in `src/own/items.ts`, and never
   by adding 1 to the latest on disk. A version that was published and then
   removed keeps its number: replies to it would otherwise point at another text.
4. Read the user's tree with `readTree` before writing anything that
   depends on what is there, as `react` does to skip an emoji the user
   already has on that content.

## Images

1. Write an image only through `writeOwnPost` or `writeOwnPhoto`, which clean it with
   `cleanImage` in `src/image.ts`. A photo can hold its owner's home address,
   and publishing is permanent, so no way of posting may skip this.
2. `cleanImage` lists what it keeps. Never change it to list what it drops: a
   new kind of metadata would then be published.
3. Treat the bytes as hostile. Check every length against the end of the
   file, and throw only `ImageError`. `test/image.test.ts` cuts off and
   damages an image of each kind at every byte.
4. Read how wide and high an image is with `imageSize`, which reads only its
   header and throws only `ImageError`. `writeOwnPhoto` refuses a picture
   that is not square or is too large with it, and changes no picture: the
   command line has nothing that draws one.
5. An image of a private post goes through `writeOwnPost` too, which cleans it,
   makes it smaller with `scaleImage` in `src/own/scale.ts` when it is still over
   the user's limit, and seals it. Do that here and not in the page or in
   `src/cli.ts`, so that the app and the command store the same image. Only
   `src/own/scale.ts` may load the library that reads pixels: it is C code in the
   process that can read the key file.
6. `readTree` checks what is inside images only with `checkFiles`, because
   that reads all of each one. Use it to publish, to verify and to list
   connections, and not to build the feed: the image is checked again when it
   is served. Of a sealed file it checks the size and the hash, which is all that
   anyone can check without its key.

## Removing items

1. `item remove` and `reaction remove` delete content. They go through
   `removeOwnItem` and `removeOwnVersion` in `src/own/items.ts`, which delete
   inside the user's own tree and nothing outside it, and then delete the
   files of what was removed that `spareFiles` in `src/tree.ts` gives. Add any other removal
   the same way, never with a path built in `src/verbs/`, `src/cli.ts` or `app/`.
   `file remove` goes through `removeOwnFile` there, and only for a file that
   `spareFiles` gives. That is none while an item cannot be
   read: it could use any of them, and a newer nntp2 may read it.
2. After a removal, print `removedNote` from `src/privacy.ts`, with the `sent`
   in the verb's result. Work that out with `sentOf`: from every commit that
   the host is known to have had, and not from the newest alone. Never say
   that published content is gone. See "Published is permanent" in the
   [content skill](../content/SKILL.md).
3. `item edit` writes the next version with `editOwnItem` and keeps the earlier
   ones. It says that anyone who fetched them may keep them. When the reference
   names a version and there is a newer one, it refuses and saves nothing.

## Reading for the reader

1. `readTrees` reads a connection's items only from `<their public key>/`
   inside the copy named by `dirName`. Another tree in the same copy is
   not theirs to publish, and a stray is never read.
2. `feed show` prints a bar before each line of a text, and `wrap` in
   `src/cli.ts` breaks a line that is wider than the terminal. Pass anything
   else that a stranger wrote through both. The terminal starts the rest of a
   long line at the left edge, where it could pass for the name of an author.
3. `buildFeed` in `src/feed.ts` must not call itself, and puts no reply
   deeper than `MAX_DEPTH`. A stranger decides how long a chain of replies is,
   and code that follows a thread by its depth runs out of stack.
4. `readTrees` drops problems without a word: a file that fails is missing. It
   drops a private item that does not open too. `readTreesApart` gives those in
   `sealed`, only so that a link to one can say that it is private. Listing
   problems is for `readTree`, which `publish` uses on your own tree.
5. `peek` and `openPeek` in `src/git.ts` read a repository a file at a time and
   delete what they fetched when done. `openPeek` keeps it open for several
   reads, so call `close` in a `finally`. They give the exact bytes: a private
   item is not text.

## Writing the profile

1. Start from the profile on disk and change only what the user asked to
   change, through `changeProfile` in `src/own/profile.ts`. It passes on
   every other part, so headers written by a newer tool survive. See the [changing-the-format skill](../changing-the-format/SKILL.md).
2. Set a new `updated` time on every write. Readers keep the newest profile
   they have seen, so an old time would hide the change.

## Publishing

1. Stage only `<public key>/` and `.gitignore`, by path. Never `git add -A`
   on the whole content repository: a stray file there, such as notes or a
   copied key, would be published, and publishing is permanent. List what
   changed there with `ownChanges` in `src/tree.ts`, and not with `changes`
   in `src/git.ts`. It has the posts and images that the user's git settings
   ignore, which would otherwise be left out without a word, and no other
   ignored file.
2. Call `keyState` and verify the whole tree with `readTree` before
   any commit, and `keyInUnpushed` again before the push, as "The secret" in
   the [keys-and-encryption skill](../keys-and-encryption/SKILL.md) says. One problem in the tree stops the publish, and nothing is
   committed, so a broken or foreign file is never published.
3. Commit as the handle with the address `<public key>@nntp2.invalid`, set
   in git's author and committer variables. The user's own git name and
   email may be private, and the content repository is public. Identity is
   the public key.
4. Never run a pull, a merge or a rebase in a publish, and never force. A file
   that differs from what is committed, as the memory does after any fetch,
   stops each of them. A push that fails leaves the commit in place, and the
   message says to run `nntp2 repository publish` again. When it failed
   because the host has commits that are not here, the publish runs once more
   by itself, and `take` in `src/own/host.ts` gets them. What becomes of that
   commit is under "Commits that were not pushed".
5. With the `branch` setting, refuse to publish from a checkout on any other
   branch. Switching it would mix an experiment with real content.
6. Compare `shown` with the `hash` of the state inside `changing`, just before
   the commit. Put anything new that a publish sends into `hashOf` in
   `src/own/publish.ts`, or it can go out without the user having seen it. The
   index is the exception, because it follows from the rest.
7. Only `publish` writes `index.json`, with `buildIndex` in
   `src/indexfile.ts`, after it has checked the tree and before it commits. A
   post that is not published is then never in it. Nothing else writes it or
   repairs it. With `only: "profile"` the posts that wait are on disk, so it is
   made from what is committed, in `committedItems`, and never from the tree:
   it would name posts that nobody can fetch, and give away that they exist.
8. Leave the index out of `changes` in `publishState`, and out of what decides
   whether a commit not pushed is public or private. A stale index alone would
   otherwise ask a user to publish who has written nothing, and a private post
   would count as a public change. `INDEX_NOTE` in `src/privacy.ts` tells the
   user that it goes along.
9. `only: "profile"` adds nothing to what the user published but the profile
   and `.gitignore`. It does not read the posts, so a broken one does not stop
   it. What an earlier publish committed goes along, without what the user has
   removed or changed since: `changedSince` finds that, and the index is made
   after it is taken out.
   `only: "memory"` adds nothing but the private memory. What an earlier publish
   committed does not go along: `commitMemory` puts every path of it back with
   `replaceCommits`, so the files wait on disk. It leaves the index alone, and
   takes the name of the author from the profile that is published, because the
   one on disk can have a handle that waits.
10. While the user moves, a publish also goes to the old place. The
   [moving skill](../moving/SKILL.md) has the rules.
11. Every publish seals the private memory anew with `sealForPublish`, also
   when nothing in it changed and with `only: "profile"`, and commits it with
   the rest. While the clock is right, nobody can then tell which publish
   changed it. No other commit
   holds the file, and the message of the commit says nothing about it.
12. Leave the memory out of `changes`, of what waits, and of a discard, as the
   index is. A change to it starts no publish, but for going back to "on-demand". `repository publish` with
   nothing that waits sends the memory alone. A memory that has to stay as it
   is, because it is newer, does not open or is not signed by the user, stops no publish and is left out
   of it.
13. Never give the user git commands that get what another computer published.
   A publish and a move get it themselves, so a message says to publish. Of
   the two memories, `keepLaterMemory` in `src/own/memory.ts` keeps the one
   that was saved later, with the later choice of when to publish.

## Publishing to a static host

There are two kinds of upload. A folder, a bucket and a web server get files one
by one: the rules here are about those. Firebase Hosting takes a whole site at
once: see "Replacing a whole site" below.

What the user sees is under "Publishing to a static host" in the
[README](../../../README.md#publishing-to-a-static-host).

1. Upload one commit, with `upload` in `src/own/upload.ts`, and only the files
   that the index in it names. Never read what is on disk for it: that can be a
   post that is not published, or the key file.
2. Keep the order: the files, the index, the deletes, then `noteOnOrigin`. The
   index then never names a file that is not there, and an upload that was cut
   short is done again, because `origin` does not have the commit yet.
3. Get the index from the target before anything is put, and not from the public
   address, which can be a CDN with an old one. Stop with `PublishedElsewhere`
   when it is of no commit that this computer sent. Do not accept one of any
   older published commit: another computer can have gone back to that content
   by deleting a post, and the upload would bring the post back. A host can
   keep old copies too: `get` in `src/targets/s3.ts` asks for a new address
   each time, so that Google Cloud Storage does not give one.
   Every file that the index does not name needs a check of its own, on both kinds
   of static host: a publish that changes only such a file must be noticed by another
   computer. The private memory is the only one. `upload` reads it before anything is put,
   and stops with `OtherMemory` when no commit that this computer sent has it.
   `publish` then takes it with `keepLaterMemory`, and tries again, once.
4. Delete only under `<public key>/`. The rest of the place can be someone's site.
5. A target only lists, gets, puts and deletes. Add a kind as a file in
   `src/targets/`, with its settings in `targetFrom`. It decides nothing about
   what is published. Two members are optional: `atOnce`, for a target that
   sends many files in one go, as `src/targets/sftp.ts` does, and `keeps`,
   for a stray that `upload` leaves and reports, as a page of a website
   beside the tree. `list` still gives every file it finds.
6. Keep the settings of a target on the remote `origin` in `me/`, through
   `keepTarget`, so that they go with the address they belong to. Keep what signs
   in in `.env`, which `sign-in set` writes, and out of every message: a host can
   repeat what it was sent.
   A web server needs nothing there: `sftp` signs in with the user's own SSH
   key or agent.
   A bucket that someone shares is opened through `sharedTarget` in
   `src/targets/shared.ts`. It says whose place refused the key, and takes "no" for a
   file that is not in the list as "not there": a key that may list only its own
   folder can get that answer.
7. Ignore the key file in `.git/info/exclude`, and not in a `.gitignore`, which
   would wait to be published and never be uploaded.
8. In a test, start from `test/statichost.ts`. It puts a stand-in for
   `fetchFile` in place, because the public address is read at the end. For
   a web server, `test/sftp.test.ts` also puts `test/fakesftp.ts` in place of
   the `sftp` program, run with `process.execPath` so that it works on
   Windows too. Never reach a real server from a test.
9. `src/connect/` has a file for each host where `repository connect` makes a
   bucket, which gives the functions of `Connection` in `host.ts`: `who`,
   `make` and `open`. `hosts.ts` has what the command and the page say of each,
   and `src/verbs/connect.ts` the steps. Do these for a new host:
   1. Write the name of the bucket down before it is made, as `connect` does,
      and have `make` take one that the account has already as made. A try that
      stops would otherwise leave a bucket that nobody knows of.
   2. Never delete anything there, and never change a setting that covers more
      than the one bucket.
   3. Take the key or the token out of whatever the host says. Send S3 requests
      with `sender` in `src/targets/s3.ts`, which does.
   4. Say what to do in each refusal, with `advised` in `host.ts`.
   5. Add a stand-in to `test/connecthosts.ts`. It checks each signature.

## Replacing a whole site

What the user sees is under "Publishing to Firebase Hosting" in the
[README](../../../README.md#publishing-to-firebase-hosting).

Do not add Netlify. It was built and taken out, because each publish costs: 15
credits for a production deploy on every plan, from the same credits that
reading uses. Free has 300 a month, so at most 20 publishes, and Pro, for $20,
has 3,000, which is 200
([Netlify's page](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/),
read on 2026-12-24). "Left out" in
[deploy-hosts](../../../docs/plans/done/deploy-hosts.md) has the rest. Before adding any
host, look for what it charges for each deploy.

1. `upload` checks the index that is there and notes what was sent, for both
   kinds. In between, `replaceSite` in `src/own/site.ts` keeps this order: refuse
   someone else's site, with `refuseOtherSite`, start a version with the hash of
   every file that is committed, send what the host lacks, make it the version
   that people get, delete the older ones, then `noteOnOrigin`. Before the
   new version is shown it asks whether people still get what they got when the index was read.
2. Read such a site only with `siteReader`, at the address people read: the
   host's API gives no file. It asks the host too when that address says "not
   there", so that a site behind a password is not taken for an empty one.
3. Never leave an older version without a word. A post that the user removed is
   still in it. A delete that fails is a warning with the page that deletes it, and
   never fails the publish. `noteOlderCopies` keeps it in git's settings, so that
   it is said until a publish, also one with nothing new, has deleted them.
4. Delete only versions that nntp2 made. Ask what is live just before, and delete
   nothing when it is not the version just sent. A host marks each version it
   starts, and `versions` says which are `ours`. A site that is turned off, or has
   only previews, shows nothing and is still someone's.
5. Never delete a version before the host says that the new one is the one people
   get. `show` of a `SiteHost` throws when it is not.
6. A host is a `SiteHost`, from `src/deploys/host.ts`, in a file in `src/deploys/`.
   It asks through `asker`, which uses HTTPS alone, follows no redirect and takes
   the token out of what the host says, before that is cut. Check any other
   address that a host gives before a token goes there, as `start` in `src/deploys/firebase.ts` does.
7. `pack` must give the same bytes on every computer and each time, or every
   file is sent again.
8. In a test, start from `test/sitehosts.ts`, which stands in for the host, as
   `test/firebase.test.ts` does.

## Commits that were not pushed

A push can arrive and still report a failure. So a commit that was not pushed
may be published, and nobody knows until the host is asked.

1. Replace or discard a commit only inside `afterSent` in `src/own/host.ts`,
   and only those after the `base` that it gives. It asks the host when `HEAD`
   has a commit that no branch of `origin` is known to have had. Anything else
   could rewrite a commit that others have, and the next push would be
   refused.
2. Treat a host that cannot be read as unknown. Commit, replace and discard
   nothing, and say why. Never guess from the error of a push.
3. A commit of the host that was never here came from another computer. Take
   it with `take` in `src/own/host.ts`, inside `afterSent` or
   `getPublished`, and nowhere else. It writes the files before it moves the
   branch, so that one that is cut short never leaves what the other computer
   published as something that this one removed. Refuse only when the two
   share no commit. One that was here before, by `wasHere`, arrived after it
   was replaced or discarded. What is new goes after it.
4. Ask with `fetchOwnBranch`. It never moves the note of what `origin` has back
   to an older commit, because a commit that was there once was published. It
   has no sign-in, as any other reading.
5. Wrap everything from the question to the end of the push in `sending`.
   Without it, one publish could replace the commit that another is sending.
   Take it before `changing`, and never inside: it lasts as long as the
   network does.
6. Replace commits with `replaceCommits` in `src/git.ts`, which makes the new
   one first and then moves the branch in one step. It keeps what those
   commits have outside the user's tree. Write the index again whenever
   commits are replaced, or it could name a post that is in none.
7. `discard` in `src/own/discard.ts` is the one thing that puts files back or
   deletes them by what is published. It moves the branch first, and then goes
   by what differs, so one that is cut short can be run again. It touches only
   `.gitignore` and `<public key>/`, and never the key file. Never use
   `git clean` or `git reset --hard` for it: they reach the user's other files.
8. `discards` in `PublishState` is what the user is shown before that. Put there
   anything new that a discard would change.

## Messages

1. Print an error to stderr as `nntp2 <thing> <action>: <message>`. The
   [verbs skill](../verbs/SKILL.md) says which exit code it has.
2. Say in the message what to do next, such as which command to run first.
3. A command that changes what the user wrote says that nothing is published
   until you run `nntp2 repository publish`, through `sayWaits` in
   `src/cli.ts`, which says nothing when the user publishes at once. The command
   then publishes, and says "Published." One that signs the profile says
   what becomes public, then publishes it and says so. `identity set` asks first
   until the profile is out, because that makes the public key public.
4. `repository publish` shows the files it will publish, public and private
   apart, each with its own warning from "Published is permanent" and "Private"
   in the [content skill](../content/SKILL.md), then asks once. Without `--yes` and with no terminal it exits with `2` and
   publishes nothing.
5. After any publish, `sayPublished` in `src/cli.ts` prints every warning of the
   state. Some are found only by that publish, such as that people do not get
   what was uploaded, and nothing else would say them.
6. Never print the secret. `identity create` prints the public key and the key file's
   path, and nothing else about the key.

## Tests

1. Test what a verb does in `test/verbs.test.ts`, with no process. Test what
   belongs to the command, such as its exit codes, what it prints and that it
   asks before a publish, in `test/cli.test.ts` by running `src/cli.ts` in a new
   process against a fresh git repository in a temp directory, with
   `NNTP2_ME_DIR` set. Never point a test at the real `me/`. A test that
   `npm test` runs never uses the network. `npm run walkthrough` is the one
   that uses real repositories.
2. Stand in for a connection's GitHub repository with a bare repository in a
   temp directory. `publishedUser` in `test/helpers.ts` makes one with a
   signed profile already pushed.
