# Private memory: what the app remembers about you, encrypted in your repository

## Goal

What the app remembers about a person is kept in one encrypted file in their
own content repository, which only they can open: their preferences, the
groups they stopped reading, and when each connection was last fetched.
Someone who sets nntp2 up again from their repository and their key finds
the app as they left it. Until now these were scattered over the browser and
git's own directory, and were lost with either.

## Design

"Private items" in the [format](../../docs/format.md#private-items) says how
something is sealed to its readers. The private memory is sealed the same
way, to one reader, its author. The format and the README are not changed
with this plan: they describe what is built, and the bytes below are not
final until `/crypto-review` has read them. The build changes them, as "Docs
and skills" lists.

### What it holds

1. Anything that is about the person's dealings with the app and meant for no
   one else: their preferences and how they see things, what the app
   remembers between runs, what is read and unread, and the times of what
   they did.
2. It is the person's, and has no part for one computer. A person who uses
   two computers has one memory.
3. It may come to hold more, such as a log, the places the person published
   to before, and the earlier keys of their connections. So what it holds is
   JSON, an object with a name for each part. An app keeps a part whose name
   it does not know and writes it back unchanged, and a new part needs no
   change to the format.
4. This plan puts in everything that is kept elsewhere today and belongs in
   it:
   1. What `app/web/useStored.ts` keeps in the browser: the look and the two
      themes, what a pull does, whether Return sends, the slash key, and the
      questions the person asked not to be asked again.
   2. The groups the person stopped reading, which `src/own/stopped.ts` keeps
      in `nntp2-stopped`.
   3. For each connection, by public key, the time of the last fetch that
      brought something and of the one before it.
      [tab-update-marks](tab-update-marks.md) reads them, and says
      what they mean.
5. `nntp2.publish` stays in git's settings for `me/`. The
   [structure skill](../../.claude/skills/structure/SKILL.md) says it may
   differ on another computer, so it is not the person's.
6. Nothing that is a secret for someone else's service goes in, such as a
   token for a host. Those stay where "Settings and secrets" in the structure
   skill puts them.

### The file

1. It is `<public key>/private-memory.txt`, beside `profile.txt`. There is
   one, and each save replaces it. The tree does not grow.
2. It is a signed file with `nntp2`, `author`, `updated` and
   `type: application/x-nntp2-private-memory`, and no `id` or `version`.
3. Its body has the parts of a private item's body, in the same order:
   `commit`, `count`, `slots`, `salt`, `sealed`. `count` is 1, and the one
   slot is the author's.
4. The keys are derived as for a private item, with two differences. Where a
   private item uses its item key, this uses `<public key>/private-memory.txt`
   then the `updated` time. The texts that go into a hash or a key say
   `private memory` where a private item's say `private`, so that a key made
   for one can never open the other.
5. The content key and the `salt` are new each time it is sealed, as for a
   private item, so no key encrypts two things.
6. What `sealed` holds, once decrypted, is a 4-byte length, big-endian, then
   that many bytes of JSON in UTF-8, then zeros up to the next multiple of
   10,240 bytes, and at least 10,240. Its length then says only how many
   steps of 10,240 bytes are in use.
7. `index.json` does not list it. A reader other than its author ignores it,
   as "Content repositories" in the format says of any file it does not know,
   so no app that is in use breaks, and the `nntp2` version does not change.
8. Each version stays in the history of the repository, as each version of
   anything published does. A key that leaks later opens all of them. That
   is accepted.

The user runs `/crypto-review` on this plan before the build starts, and on
the pull request before it merges.

### When it is written

1. Whenever something in it changes, the app seals it, writes it and commits
   it in `me/`, as it does when a private post is saved. A fetch that brought
   something makes such a commit, and so does a change of preference. As
   often as needed is right: nothing is batched.
2. Every publish seals it again, with a new content key and a new `salt`, and
   commits it before sending, whether or not anything in it changed. Someone
   outside then cannot tell a publish that changed it from one that did not.
3. A change to it never starts a publish, also when "at once" is chosen. It
   goes with the next publish that something else starts.
4. Commits that change only this file do not count as work that waits to be
   published. Otherwise a fetch alone would make the app say that something
   is not published.
5. The latest wins. There is no merging, because nntp2 has no notion of two
   computers changing one repository at once. When the file in `me/` is
   replaced by a newer one from elsewhere, the app reads the newer one.
6. One that does not open, or breaks a rule above, counts as missing: the app
   starts with an empty memory, says so once, and replaces the file at the
   next change. It never stops the app.

### Reading and changing it

1. The verbs are under a new thing, `memory`, as the
   [verbs skill](../../.claude/skills/verbs/SKILL.md) says: `memory show`
   gives what is in it, and `memory set` changes one part.
2. `src/own/memory.ts` is the one place that opens, changes and seals it,
   inside the lock that every change to `me/` waits for. Nothing else reads
   the file.
3. The page asks the server for the preferences and changes them through
   `memory set`. `useStored` keeps its shape for the components that use it.
4. The browser still keeps a copy of the look and the two themes, and only
   those, so that the page can be drawn in the right colours before the
   server has answered. The memory is what counts when the two differ.
5. `stoppedGroups` and `setStopped` keep their names and read and write the
   memory.

### Moving what exists into it

1. The first time the app runs with no `private-memory.txt`, it makes one
   from what is there: the ids in `nntp2-stopped`, and no times for any
   connection.
2. The first time a page loads and the memory has no preferences, the page
   sends what the browser holds under the keys listed above, once.
3. `nntp2-stopped` is deleted after its ids are in the memory. The other
   keys in the browser are removed after they are sent.
4. A connection with no times yet gets them at its next fetch that brings
   something. `fetchedAt` in `ConnectionView` stays as it is in this plan.

## Steps

1. `src/memory.ts`: seal and open the body, with the padding, using what
   `src/private.ts` and `src/seal.ts` already have. No Node code beyond
   theirs.
2. `src/own/memory.ts`: read, change and commit the file in `me/`, the first
   making of it, and the one that does not open.
3. Publishing: seal again and commit before sending, put the file in what a
   publish sends, also to a static host, and leave commits of this file
   alone out of what counts as not published.
4. `src/verbs/memory.ts` with `memory show` and `memory set`, and how they
   print in `src/cli.ts`.
5. `src/own/stopped.ts` reads and writes the memory, and moves the old file.
6. `src/connections.ts` records the two times for each connection whose
   fetch brought something.
7. `app/web/useStored.ts` and the hooks that use it read and change the
   memory, with the copy for the look, and send what the browser held once.
8. Scenario 54 in `docs/walkthrough.md` and `scripts/walkthrough.ts`.
9. The format, the README and the skills, as "Docs and skills" lists.

Steps 1 to 6 can merge before step 7, as a pull request of their own.

## Tests

1. What is sealed opens with the author's key and gives the same JSON, and
   does not open with another key.
2. Sealing the same memory twice gives different bytes throughout the body.
3. The decrypted length is 10,240 bytes for an empty memory, and 20,480 once
   the JSON with its length passes 10,240.
4. A part with an unknown name is still there after another part is changed.
5. A key derived for a private item does not open a memory, and the other
   way round.
6. A file with a bad signature, a second slot, a wrong `type` or padding to
   another length counts as missing, and the app starts with an empty one.
7. A publish with nothing changed commits a file that differs from the last
   in every part of its body, and sends it.
8. A change to the memory makes one commit and starts no publish, with "at
   once" chosen as well.
9. After a fetch that brought something and nothing else, the app does not
   say that anything waits to be published.
10. Two fetches that brought something leave both times for that connection.
    One that brought nothing changes neither.
11. With `nntp2-stopped` holding two ids and no memory, the memory holds the
    two and the old file is gone.
12. A page with a look in the browser and none in the memory sends it once,
    and a second load sends nothing.
13. `index.json` does not list the file, and a connection that fetches the
    repository verifies it as before and shows nothing of the file.
14. `memory show` and `memory set` pass what `test/verbs.test.ts` asks of
    every verb.
15. Scenario 54: facetcounter-test chooses a theme and stops reading a
    group, publishes, and sets nntp2 up again from the repository and the
    key in an empty directory. The theme is chosen and the group is still
    stopped.

## Docs and skills

1. `docs/format.md`: a section "Private memory" beside "Profiles", the path
   under "Content repositories", and the line in "What a reader must
   tolerate".
2. README: what the private memory holds and who can read it, under
   "Private posts" or beside it, that it is published again with every
   publish, and that every version stays in the history.
3. The `structure` skill: items 9 and 10 of where state belongs, which name
   `nntp2-stopped` and say that a setting only the page follows stays in the
   browser.
4. The `commands` skill: what a publish seals and sends, and what does not
   count as not published.
5. The `keys-and-encryption` skill: the second thing that is sealed, and how
   its keys differ.
6. The `front-end` skill, where it names `useStored`.
7. `docs/walkthrough.md`: scenario 54 and its row.

## Done when

1. Scenario 54 passes: a theme and a stopped group come back from the
   repository and the key alone.
2. A publish with nothing changed sends a `private-memory.txt` that differs
   from the last one.
3. `/crypto-review` has been run on the pull request, and what it found is
   fixed or written down as an issue.
4. `npm run check` passes.
