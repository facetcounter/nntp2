# Move to another host

## Goal

A user can move their content repository to another host, or rename it, and
keep the people who read them. Their profile says where they publish now,
signed. Whoever reads them is told, and follows them there with one press.

## Design

### What stays the same

A user is their public key, and not their address. References, replies,
reactions, private posts and groups all name the key, so a move breaks none of
them. The address is in two places only: in `me/`, as git's `origin`, and in
the `connection` line of each person who reads the user. This plan changes
both.

### The `location` header

A profile may have one more header:

```
location: https://codeberg.org/philLapsley/philLapsley-nntp2.git
```

1. It means "this is where I publish now". It is there 0 or 1 times.
2. Its value is an address that anyone can read with no sign-in, as a
   connection's `location` is.
3. A reader ignores one that is malformed or given twice, and keeps the rest
   of the profile, as with `encrypt`.
4. `repository move` writes it, and every later signing of the profile keeps
   it. A user who never moved has none.
5. The format stays version 1. A tool that does not know the header ignores
   it when reading, and keeps it when writing.

Two addresses are the same when `publicAddress` gives the same for both. For
GitHub, the case of the letters does not count either.

### Moving your own

`nntp2 repository move <git-url> [--push <git-url>]` takes the same addresses
as `repository init`. It copies what is already published to the new place,
and publishes nothing that is not public yet:

1. Refuse before the setup is complete, and with the `branch` setting on.
   Other branches are not moved.
2. Read the new address with no sign-in. It must be empty, or have only
   commits that `me/` has. So a move that stopped half way can be run again,
   and a user can move back. Anything else is refused, and nothing is
   overwritten there.
3. Push the last published commit there, and not `HEAD`, which may hold
   commits that were never published. If this fails, nothing has changed.
4. Read the new address again with no sign-in, and check that the commit is
   there. If it is not, the new repository is private or the address people
   read is wrong. Stop, with nothing changed in `me/`.
5. Keep the old address to push to as a git remote in `me/` called
   `nntp2-before-move`. Then give `origin` the new addresses.
6. Sign the profile with the new `location`.

The profile then publishes itself, as
[publish-first-profile](publish-first-profile.md) says. The move is now in its
**transition**: `repository publish` pushes to `origin`, and then the same
commit to the old place, also with `only: "profile"`. People at both places get everything new, and the
profile at the old one says where the user went.

1. The transition lasts until the user ends it, with
   `repository move --finish`, or "Stop publishing to the old place" in the
   app. That removes the remote `nntp2-before-move`, and nothing at the old
   place. There is no time limit: the tool cannot know who still reads there.
2. While it lasts, the profile page and `identity show` say both addresses,
   and the question before a publish names both.
3. If the old place cannot be reached, the publish still succeeds, with a
   warning that names it and says how to finish. The next publish tries again,
   also when there is nothing else to publish.
4. `--finish` asks first when the old place never got the new `location`,
   because the people who read there will not be told. Git's own record of
   the last push there says so. For a host that is gone, the answer is yes.
   `--yes` skips the question.
5. Afterwards it says: "Leave the old repository where it is. People who have
   not fetched since you moved find you through it."
6. Another move is refused until this one is finished. The place in between
   then gets a transition of its own, so people at each place are led on.

Two more rules:

1. `repository changes` has a problem when the profile's `location` is not the
   address of `origin`: someone changed `origin` by hand, or this is the
   user's other computer. It says to run `repository move` with the address
   that is right. A user's other computer is also stopped by git, because the
   old place has a commit that it does not have. The message then gives the
   commands that point `me/` there at the new address and pull.
2. Renaming a repository on GitHub needs nothing special. GitHub sends the old
   address on to the new one, and pushing the same commit twice does nothing.

In the app, the profile page gets "Move to another place": a box for the
address, one for the address to push to, and what will happen, in three
sentences. [where-you-publish](../ready/where-you-publish.md) puts it on its
card, if that is built first.

### Reminding the people who read you

While the transition lasts, the people who still read the old place are asked
to change their connection, in two ways.

**Their own nntp2 reminds them.** The old place has the new `location`, so
each reader's tool knows. Besides the notice on the Connections page, a line
at the top of the feed says: "philLapsley has moved, and will stop publishing
where you read them." It has the buttons "Read them there" and "Not now".

1. "Not now" hides the line until the next fetch. It is kept in the browser,
   as the other preferences are, and the notice on the Connections page stays.
2. Several people who moved share one line, which leads to the Connections
   page.
3. `feed show` and `connection pull` end with the same line.

**The user reminds them.** The profile page lists, under the two addresses,
"Still reading you at the old place", and `identity show` does too.

1. The list is the user's connections whose own profile, in the copy here, has
   the user's key with an address that is not the new one. It needs no network,
   and is as old as the last fetch. Someone who followed the move leaves the
   list once the user fetches.
2. It says: "Only your connections are listed. Others may read you there too."
   Nobody can know who they are.
3. "Remind them" opens a new private post to the people on the list, already
   written: where the user publishes now, and how to change the connection in
   the app and with the command. The user can change it, and nothing is sent
   until they post and publish. Anyone with no encryption key is left out and
   named, as in any private post.
4. "Tell everyone" opens the same text as a public post. It is for the
   readers who are not on the list, and for those whose nntp2 is too old to
   know the header: they see posts, and no reminder.
5. When the list is empty, the page says so beside "Stop publishing to the old
   place". When it is not, finishing names the people on it and asks first.
   The tool never posts or finishes by itself.

### When a connection moves

`connection pull` reads the old address as it does now. If the verified
profile there has a `location` that is not the one in the user's line, the
connection has moved.

1. `ConnectionView` gets `moved`, with the new address. It is worked out from
   the copy on disk, and is stored nowhere.
2. The Connections page says, on that connection: "philLapsley publishes
   somewhere else now: <new address>", with the button "Read them there".
   `connection list` says the same, with the command. A fetch names each
   connection that has moved, so nobody has to look for it.
3. Nothing calls the new address until the user presses. It would tell a host
   the user has not seen who is reading, and the line in the profile is the
   user's own signed, public statement.

`nntp2 connection move <name> [<address>]` is the button. With no address it
takes the one in `moved`:

1. Clone the new address into `.incoming-`, beside the other copies.
2. Check that it has one valid profile, signed by the key in the line.
3. Refuse if its `updated` is older than that of the copy here. Otherwise a
   host could bring back an old profile.
4. Change `location` in the line, and nothing else in it: the alias, the
   handle, the fields this code does not know and the order stay.
5. Replace the copy.
6. On any failure, the line and the old copy stay, and it says why.

The line is in the profile, so it is public, and is published as every change to
the profile is: [publish-first-profile](publish-first-profile.md).

An address that came from a profile is read over HTTPS only, as a ghost's is.
One that the user typed is read as `connection create` reads it.

If someone moved twice, the second place says where the third is, and the
page offers the next step after the first is taken.

### When the old place is gone

The old copy stays, and its warning says it cannot be reached. Then there are
two ways to the new address:

1. **Someone else knows it.** If a connection of the user's has the same
   person at another address, the page says so: "brianKantor reads philLapsley
   at <address>", with the button "Try there". This comes from profiles
   already on this computer. It is shown only when the last fetch failed.
   1. Nothing calls that address until the user presses. It is the same verb,
      with that address and the same checks: the same key, and a profile that
      is not older.
   2. If the profile there has a `location` that names that address, the
      person says so themselves, and the line is changed.
   3. If not, it may be a copy that someone else keeps, or the person moved
      without this tool. The verb changes nothing and asks: "This is signed by
      philLapsley, but philLapsley does not say they publish here. Read them
      here anyway?" The app shows it as a second question. The command asks,
      and `--yes` skips it.
2. **The person says it.** They send their new address, and the user types it
   into "Their address changed" on the connection. Today the only way is to
   remove the connection and add it again, which loses the alias.

`connection troubleshoot` gives both as the advice for an address that cannot
be read, and has a note when the person has moved.

### A copy of the wrong address

When the line says one address and the copy was made from another,
`connection pull` fetches from the old one today, and only warns. It happens
when the line was changed on another computer. From now on it makes the copy
again from the address in the line, beside the old one, and replaces the old
one only when that worked and has a valid profile for the key.

### What a move does not protect against

1. Whoever has the user's private key can move their readers. They can already
   publish as the user.
2. If the old address is given up, someone else can take it. They cannot sign
   as the user, so they can show an old copy or nothing. Readers who had not
   been told are then stuck, which is why the old repository should stay.
3. What was published at the old place stays public there, also after it is
   removed from the new one.

### Left out

1. Publishing to more than two places, or to two for any reason but a move.
2. Following a move without asking.
3. Making the new repository for the user. They make it, or
   [git-hosts](../ready/git-hosts.md) does once it is built.
4. Moving to a static host. [static-hosting](../ready/static-hosting.md) adds
   the pushing. The header and the reader's side need no change for it.
5. Changing the key. A new key is a new user.
6. Using the header for ghosts and for people in a group who are not
   connections. Both get newer addresses from other people's lines and
   messages already.

## Steps

1. The header in `docs/format.md` and `src/profile.ts`.
2. `connection pull` makes a copy again when its address is not the line's.
3. `connection move`, with a function in `src/own/profile.ts` that changes one
   line, and `moved` in `ConnectionView`.
4. The addresses that other connections have, and the advice in
   `src/troubleshoot.ts`.
5. `repository move`, the second push in `repository publish`, and `--finish`.
6. The app: the Connections page and the line in the feed, then the profile
   page, with the list and the two posts.
7. The documents.

Steps 1 to 4 can be a pull request of their own, and should reach people
before step 5: a reader whose nntp2 does not know the header is not told.

## Tests

All use local bare repositories.

1. **The header:** it is written, read and kept when the handle changes. One
   that is malformed or there twice is ignored, and the profile still reads.
2. **The whole way:** Phil moves and publishes. Brian fetches, sees the new
   address, presses, and gets Phil's next post. Brian's alias for Phil stays.
3. **Nothing unpublished goes out:** a move with a commit that was not pushed
   and a post that is not committed sends neither.
4. **A move that fails:** an address that cannot be pushed to, one that cannot
   be read without a sign-in, and one with other content each leave `me/` as
   it was. A move stopped after each step can be run again.
5. **The transition:** each publish reaches both places until `--finish`, and
   only the new one after it. When the old place cannot be reached, the
   publish succeeds and warns, and the next one brings it up to date, also
   with nothing else to publish. `--finish` asks when the old place was never
   told. A second move before it is refused.
6. **Moving back** to the first address works after `--finish`, and readers at both end there.
7. **The reader's checks:** another key's profile, an older profile, two
   profiles and no profile are each refused, and the line and copy stay.
8. **Nothing is read unasked:** a fetch after a move does not contact the new
   address. One that came from a profile and is not HTTPS is refused.
9. **The old place is gone:** Brian's address for Phil is offered only after a
   failed fetch. When the profile there names it, one press is enough. When it
   does not, nothing changes without a second yes.
10. **The same address** in SSH and HTTPS form, or in other letters, is not a
    move.
11. **Reminders:** the line shows in Brian's feed after a fetch, goes with "Not
    now", comes back at the next fetch, and is gone for good once Brian has
    followed. Brian is on Phil's list until Brian has followed and
    Phil has fetched it. "Remind them" makes a post for those people alone, and
    publishes nothing. `--finish` names whoever is still on the list.
12. **The copy of the wrong address** is made again. When that fails, the old
    copy stays.

## Docs and skills

1. **Format:** "Profiles", with the table, and the advice under "Connections".
2. **README:** a section "Moving to another place", the command list,
   `repository publish`, `connection pull`, and "Trust", which says where a
   location comes from.
3. **Skills:** connections (who may change a line, and that nothing calls a new
   address unasked), commands and verbs.
4. **Other documents:** `docs/walkthrough.md`, with a scenario where Phil
   moves and Brian follows, and `site/verbs.ts`.

## Done when

1. Phil moves to a second repository. Brian presses "Fetch",
   then "Read them there", and sees what Phil posts next. Someone who does not
   press sees it too, until Phil finishes the move.
2. With Phil's old repository deleted, someone who follows Phil and Brian
   finds Phil through Brian's line.
3. `npm run check` passes.

## Result

All seven steps are built, in one pull request: nobody uses nntp2 yet who would
have to update before step 5.

1. **The header:** `location` in `src/profile.ts`, and "Moving" in
   `docs/format.md`. Every signing keeps it.
2. **A copy of the wrong address:** `refreshConnections` in
   `src/connections.ts`.
3. **`connection move`:** `moveConnection` in `src/connections.ts`,
   `moveOwnConnection` in `src/own/profile.ts`, `sameAddress` in
   `src/githubaddress.ts`, and `moved` in `ConnectionView`. `connection list`
   and `connection pull` name who moved, with the command to run.
4. **Other people's addresses:** `elsewhere` in `ConnectionView`, beside
   `unreachable`, and the advice in `src/troubleshoot.ts`.
5. **`repository move`:** `src/own/move.ts`, `src/own/place.ts` for the old place,
   `src/own/publish.ts` for the second push, and the words in `src/moving.ts`.
6. **The app:** `app/web/Follow.tsx` and `app/web/useFollow.ts` for following
   someone, `app/web/Place.tsx` for the profile page, and "!" beside a connection
   in `app/web/Connections.tsx`.
7. **Tests:** `test/profile.test.ts`, `test/moves.test.ts`,
   `test/moverepository.test.ts`, `app/web/Follow.test.tsx` and
   `app/web/Place.test.tsx`.

What the design left open, or where this differs:

1. An address that the user gives is also read over HTTPS only when it is in
   anyone's profile. The verb cannot tell one that was typed from one that was
   copied from what it printed.
2. The second question is `question` in the result, and `confirm: true` in the
   input is the yes. `--yes` sets it. With no terminal the command gives the
   question and exits with 1.
3. The question is also asked for an address that the person sent, when their
   profile there does not name it.
4. A copy here in a newer format than this nntp2 reads is not replaced by an
   older one: its `updated` cannot be compared.
5. After a move, or when a copy is made again, the copy is a new clone. So the
   mark for answers to ghosts counts all of them as new until the next fetch.
6. The rules are in a skill of their own, `moving`, because the connections
   skill had no room for them.
7. The people in `test/privateposts.test.ts` go back to the same paths for each
   test. Their lines named other addresses than their copies came from, which
   a fetch now puts right.
8. The plan had no "!" in the left column. The user asked for it: without it
   nothing on the other pages says that a connection waits for something to be
   done. It is also there for someone who could not be reached or has no copy.
9. The app says that nobody on the list is left only as of the last fetch.
10. `npm run walkthrough` cannot run the scenario in `docs/walkthrough.md`: it
   publishes to a branch, where a move is refused. Nothing was tried against a
   real host.
