---
name: connections
description: Read this when you change `src/connections.ts`, `src/brought.ts`, `src/staticcopy.ts`, `src/fetchfile.ts`, `src/copies.ts`, `src/ghosts.ts`, `src/groups.ts`, `src/invited.ts`, `src/since.ts` or `src/troubleshoot.ts`, or how connections are found, or how their copies in the connections directory are made, fetched, verified, listed or deleted.
---

# Connections

A connection's copy is a clone of their content repository in the
connections directory, or their files alone when they publish on a static host. "Workspace" in the [README](../../../README.md) says
how the directory is laid out. Where the code goes, and how commands print
and exit, is in the [commands skill](../commands/SKILL.md).

## Rules

1. One connection's problem is a warning on that connection, never an
   exception. `refreshConnections` and `listConnections` always return
   every connection. See "Reading other people's content" in the
   [content skill](../content/SKILL.md).
2. Look up a connection's profile by the public key in your `connection`
   line. A copy with a valid profile for a different public key gets a
   warning, and its profile is not shown as your connection's.
3. Never follow a symbolic link in a copy. Check with `lstat`, or with
   `isFile` on a directory entry, before reading a file. Its owner decides
   where it leads, and reading a device such as `/dev/zero` never ends.
4. When a connection's profile or any item of theirs gives `NewerFormat`,
   warn that they publish with a newer version and that the user has to update
   nntp2. Do not count it with the files that fail verification: nothing is
   wrong with it, and what to do is different. `connect` refuses someone
   whose profile is newer, with the same advice.
5. The connections directory holds only what your profile lists. Name each
   copy with `dirName`. Report anything else as a stray, and never read,
   fetch or show content from a stray: nothing says whose it is.
6. Treat the connections directory as a cache of the profile: everything in
   it can be cloned again. `refreshConnections` deletes every stray, and
   `connect` replaces a stray that has the name it needs. Compare names
   without case before deleting, because on some disks `Phil` and `phil`
   are one folder. Only `POST` routes and commands that fetch delete
   strays. A fetch holds no lock, so `connection pull` reads the profile again
   when it ends, and lists from that: otherwise someone added meanwhile would
   be shown as a stray. `disconnect` is the one place that deletes a
   connection's copy, and only the copy of the connection it removes, after the
   line is gone.
   It leaves a copy that a connection still in the profile uses.
   `src/config.ts` refuses a connections directory that is, contains or is
   inside `me/` or the code, or that contains the key file, because a fetch
   would delete what is there. The default, `connections/`, is the one
   directory inside the code that it accepts.
   A copy that was made from another address than the one in the line is made
   again by `refreshConnections`, and replaced only once the new one has their
   profile.
7. `connect` is the one place that adds a copy for a new connection. It
   clones with `withIncoming`, into a directory whose name starts with
   `.incoming-`, or fills it from a static host, writes the
   profile, and only then renames the copy to its real name. A dot name is
   never listed as a stray, so a half-made copy is never shown, and a copy
   always has a line in the profile before it has its name. On any failure
   it deletes the incoming copy and leaves the profile as it was.
   The clone holds no lock, so the profile can change while it runs.
   `addOwnConnection` therefore checks the public key and the folder name
   against the profile as it is when the line is written. Put any other check
   that depends on the profile there too, and not before the clone.
8. `connect` never picks a name for the user. When the name `dirName` gives
   is taken by another connection, it fails and says to pass an
   alias. A name the tool made up would be shown as theirs in the reader.
   It does not record an alias that is the same as their handle, because the
   app sends the name it shows whether or not the user changed it.
   It also refuses a name that `notForWindows` in `src/files.ts` gives, on
   every system. One that is in a profile already is a warning on Windows, and
   nothing there touches its folder: `phil.` would be the folder of `phil`.
9. `update` in `src/git.ts` resets a copy to what the default branch of its
   repository holds now, so a connection who rewrote their history or renamed
   that branch is shown as they are now. Never use the copy's upstream for
   this: it is the branch that was the default when the copy was made. With no
   default branch any more, `update` throws, and the copy stays. It calls
   `keepBytes` before the reset, which repairs a copy whose files git
   changed. It never
   runs `git clean`: the tool never writes in a copy, and reads only the
   connection's own tree.
10. Pass the `branch` setting to `clone` and `update`. They read that branch if
   the repository has it and the default branch if not, so a connection who
   is not in the experiment still shows.
11. `repository verify` and every `GET` read copies from disk and never fetch.
12. Take the time of the last fetch from git's own files, `.git/FETCH_HEAD`
   or `.git`. Git changes the first when a fetch fails too, so
   `refreshConnections` puts its time back. It says when a copy was fetched
   here, and not when a fetch last brought something. That is in the user's
   private memory: see "What a fetch brought" below.
13. Read every repository with no sign-in: `clone`, `update`, `peek` and
   `readProblem` in `src/git.ts` do, through `anonymousEnv`. Do not add a
   token, a helper, an SSH key or a second way to try when reading fails.
   Content repositories are public, as "Reading and publishing" in the
   [README](../../../README.md#reading-and-publishing) says, and one that only
   you can read would look well on your computer and be missing for everyone
   else. `anonymousEnv` reads an SSH address on GitHub over HTTPS, for that one
   run of git. Never write another address in the profile or in the copy for
   this: the line is what the user chose to publish. The one thing taken out
   of it is a sign-in: pass an address that someone gave through
   `readingAddress` in `src/githubaddress.ts`, because the profile is public
   and a token in it would be too.
14. `findConnections` reads a profile with `peek`, which keeps no copy, and
   checks it as any other. What it finds is an offer and not a connection.
   The key it gives comes from the repository itself, so `FindConnection` and
   `AddConnection` in `app/web/` still ask the user to check it with the person.
15. `troubleshoot` changes nothing, and tests each thing by itself, also when
   an earlier one failed. It does not make the connections directory either:
   it tests whether one could be made. For a profile in a newer format, which is
   a `NewerProfile`, it says to update nntp2 and not to ask the owner. A failure is a `problem` only if it stops a fetch,
   and otherwise a `note`. Add a failure that people meet to `FIXES` with
   what to do, in words for someone who does not know git. Do not test or
   advise a sign-in: reading never uses one. The page of connections puts the
   result beside the connection it is of by `location`, so always give the
   address that was tested. `testDestination`, in the same file, is about the
   user's own place: it leaves nothing there, and is the one that tests and
   advises a sign-in, by the way that this computer signs in.
16. Never read an address from anyone's profile unasked, and never change one in
   a line but through `moveConnection`. The [moving skill](../moving/SKILL.md)
   has the rules for someone who publishes somewhere else now.

## What a fetch brought

1. `refreshConnections` notes in the private memory, for each connection, the
   time of the last fetch that brought something and of the one before it. It
   does so in one change, under the lock of `me/`, once every fetch has ended.
   A fetch brought something when a file is new or changed, other than the index
   and their private memory, which every publish changes. One that only took
   files away did not. The first copy, which `connection create` makes, did.
2. The time is when the fetch began: what someone writes meanwhile may not
   have come with it, and has to be new the next time.
3. `src/brought.ts` keeps what was noted of each copy already, as paths and
   hashes, in `.brought/` in the connections directory. Two fetches at once
   then do not both count the same post, and one that could not be noted is
   noted by the next. The name starts with a dot, so it is no stray. It is a
   cache, and goes with the connection.
4. A memory that cannot be written is `memoryProblem` in the result, and never
   why a fetch fails.
5. The verbs of `connection` give both times as `brought`, through `withBrought`.
   Never take `fetchedAt` for it: that is the time of the last fetch, also of one
   that brought nothing.
6. `disconnect` takes the connection's times out of the memory, and a fetch
   that ends after that does not put them back.

## Static hosts

What a user needs to know is under "Reading from a static host" in the
[README](../../../README.md#reading-from-a-static-host).

1. Look at an address with `isStatic` in `src/staticaddress.ts` before you give
   it to git. `clone`, `update` and `peek` in `src/git.ts` never get one that
   starts with `files+`.
2. Call `isRepository` before you ask git about a copy. One from a static host
   has no `.git`, and git would answer for a repository around it, such as the
   code. Such a copy has no history: give no time and no count from it.
3. Fetch only with `fetchFile` in `src/fetchfile.ts`. It checks the address in
   the `lookup` that the connection itself uses, because a name could give
   another address when it is looked up a second time. Add no setting that turns
   the check off. A test makes its own function with `fileFetcher`.
4. Keep `NotServed` apart from any other error. The first is an answer about one
   file, which is left as it was or out. Anything else means that the host was not
   reached, and the whole copy stays.
5. Write `index.json` in a copy only when every file matched it. A copy with no
   index says that files are missing, and makes the next pull look again. Do not
   record it anywhere else.
6. The time of the last pull is the time of the copy's directory. Set it only
   when a pull ends well.
7. Delete a directory left by a pull that was stopped only once it is older than
   any pull can run: another program may be filling it.

## Since when, and how well

What `trust` means, and what is worked out from history, is under "How well you
know someone" in the [README](../../../README.md#how-well-you-know-someone).

1. Work out since when someone has followed someone only with `followedSince` in
   `src/since.ts`, from the signed `updated` of each version that verifies, and
   store it nowhere. It is the owner's claim, so show it as a day and never use it
   to decide anything, as the [timestamps skill](../timestamps/SKILL.md) says.
2. Read at most `MOST_VERSIONS`, and give no time for a run that goes past the
   oldest of them: someone else decides how long their history is. Give no time,
   and throw nothing, when git fails.
3. Keep `trust` as the text it was written, and read the step with `trustOf`. A
   value that this code does not know must not make the profile invalid: a newer
   tool may have written it, and `changeProfile` keeps it.

## Ghosts

What a ghost is, and what the user sees, is under "Ghosts" in the
[README](../../../README.md#ghosts). `src/copies.ts` makes, reads and deletes
the copies, `src/ghosts.ts` says whose, and `buildThreads` in `src/feed.ts` decides what is ghost content.

1. Never read a ghost's repository unless the user asked: only `ghost preview`,
   `ghost check` and `ghost find` do. It tells a host chosen by someone else who
   is reading.
2. Read a ghost only with `cloneStranger`, `update` with `stranger`, or
   `openPeek` with `stranger`. The address comes from a connection's profile
   and the user never saw it, so git must refuse a path on this computer and
   every protocol but HTTPS. A test permits local paths with the settings in
   `test/ghosthelpers.ts`.
3. Verify a ghost copy against the key in the connection's line, in a directory
   whose name starts with `.incoming-`, before it gets its name.
4. Only the verbs of `ghost` read the copies, and nothing may depend on one
   being there. `connection create` deletes the copy of whoever was added.
5. `update` writes the commit a copy was at to `refs/nntp2/before-fetch`, after
   the fetch worked and just before the reset, and only when a file that counts
   under rule 1 of "What a fetch brought" is new or changed. A fetch on a timer
   would otherwise take the number away. `addedByFetch` lists the files
   added since, and the number by a connection's name comes from that: the
   ghosts whom those files answer, each once. Do not count in any other way or
   store the number: it must be right for a copy that a command fetched.
6. What a check found, what a lookup found, how far a check has got and why a
   ghost could not be read are in memory only. They belong to one process, so
   nothing else can rely on them.
7. `lookFor` reads one missing reply at a time with `openPeek`, and keeps no
   copy: a lookup goes up a chain through other people's repositories, and a
   copy of each would be a copy of everything they wrote. `ghost find` runs it
   only for a stand-in that the feed has, so that a page cannot make the app read
   an address it chose. Verify each file as that item by that key, and count
   what is private, a message or a reaction as not found. `fetchItem` reads the
   one item that a link names in the same way, for `item find`. The address comes
   only from the user's or a connection's lines, never from the link or the page.
8. `buildThreads` places a stand-in by the `thread` of public answers by the user
   or a connection, and only while the chain of `ref` headers has a gap. Never
   let a `thread` move something whose chain is whole, and never take one from a
   ghost's item: a stranger could put anything in any thread.
9. What a ghost wrote that is missing at the top of a thread is a stand-in only
   while something of the user's is in the thread and something public answers
   it or reacts to it. `withReplies` in `src/verbs/feed.ts` drops what a lookup
   found there once nothing of the user's is left.

## Groups

What a group is is under "Messages" in the [README](../../../README.md#messages).
`src/groups.ts` reads the people in the user's groups who are not connections,
with the same `src/copies.ts`, so rules 2 and 3 under "Ghosts" hold here too.

1. Keep these copies in `members.dir`, and never in `ghosts.dir`.
   `pullMembers` deletes each copy that no group, no private event and no vote needs, and would
   delete the ghosts that the user asked to read. A preview of a ghost can also
   move a copy to another address.
2. Take where to read someone from `locationOf`: the profile for a connection,
   else the address of the copy that is there, else `firstLocation`. The address
   in git's own settings for the copy is the only record of where someone was
   first seen. Do not write another: without a copy, the messages give the same
   address again.
3. Read nothing from a copy but the profile and the messages in groups that are
   known without it, and what "Events" and "Votes" name. Its posts are not for the feed, and a message in it does
   not make a group known.
4. Delete only folders whose name is a public key.
5. Read at most `MOST_READ` people in one fetch, and say on the group who was
   left out. One message can name 254 people.
6. One person who cannot be read is a warning on each group they are in, and
   never an error. Keep why in memory, as for a ghost.
7. Run `connection pull` before `group pull`. A group becomes known through the
   copy of a connection.

## Votes

`src/motions.ts` says which voters who are not connections to read, and the
copies are those of groups, so the rules under "Groups" hold here too.

1. Only a motion by the user or a connection makes its voters known, and the
   address to read is its `voter` line, unless there is a copy already.
2. Read nothing from such a copy but its profile, and votes and results on
   motions that are known without it.
3. Read the voters of a motion that names the user until its result is final
   or `READ_FOR` after it closed. Read those of any other only when the user
   asks, after saying that their hosts can see it.
4. `group pull` reads them after the people of groups and private events, within the same
   `MOST_READ`, and keeps the copy of each voter of a motion that is still read.

## Events

`src/invited.ts` says which people of private events who are not connections to
read, and the copies are those of groups, so the rules under "Groups" hold here
too.

1. Only an event by the user or a connection, with the user among its people,
   makes its people known. An event in the copy of someone else is left out:
   it could choose addresses for the user's computer to read.
2. Read nothing from such a copy but its profile, and private answers and
   private replies to events that are known without it, each by one of the
   event's people.
3. Read them until `READ_FOR` after the event is over, and take nothing from a
   copy after that, also when a group keeps it: everyone would otherwise see
   other answers. The event stays, with the answers of connections. What was
   under a stranger's reply stays under the event too, below a placeholder.
   `underEvents` in `src/underevents.ts` finds the event by the `thread` sealed
   in the answers, and takes it only when everyone in the answer is invited.
4. Take the address as `locationOf` does. The messages of groups come before
   events, and then the event that was made first counts.
5. Stopping a group does not stop this, also when the event is for exactly the
   same people.
6. `group pull` reads them after the groups' people and before voters, the
   soonest event first, within the same `MOST_READ`.
7. Make someone who cannot be read a warning on the event, from `eventWarnings`,
   and never an error.
