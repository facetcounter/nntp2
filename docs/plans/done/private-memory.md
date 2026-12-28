# Private memory: what the app remembers about you, encrypted in your repository

## Goal

What the app remembers about a person is kept in one encrypted file in their
own content repository, which only they can open: their preferences, the
groups they stopped reading, and when each connection was last fetched.
Someone who sets nntp2 up again from their repository and their key finds
the app as they left it. Until now these were scattered over the browser and
git's own directory, and were lost with either.

## Design

"Private items" in the [format](../../format.md#private-items) says how
something is sealed to its readers. The private memory is sealed the same
way, to one reader, its author. The format and the README are not changed
with this plan: they describe what is built. The build changes them, as "Docs
and skills" lists.

`/crypto-review` read this plan on 2026-12-27, and what it found is written
in below. The user runs it again on the pull request before it merges.
[private-memory-review](../reviews/private-memory-review.md) holds what it
could not settle.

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
4. A new part is added only by a plan that weighs item 9 of "The file": what
   goes in is published for ever, and a key that leaks opens all of it.
5. This plan puts in everything that is kept elsewhere today and belongs in
   it:
   1. What `app/web/useStored.ts` keeps in the browser: the look and the two
      themes, what a pull does, whether Return sends, the slash key, and the
      questions the person asked not to be asked again.
   2. The groups the person stopped reading, which `src/own/stopped.ts` keeps
      in `nntp2-stopped`.
   3. For each connection, by public key, the time of the last fetch that
      brought something and of the one before it. The first copy, which
      `connection create` makes, counts as one that brought something.
      `connection remove` takes that connection's times out.
      [tab-update-marks](tab-update-marks.md) reads them, and says what they
      mean.
6. `nntp2.publish` stays in git's settings for `me/`. The
   [structure skill](../../../.claude/skills/structure/SKILL.md) says it may
   differ on another computer, so it is not the person's.
7. Nothing that is a secret for someone else's service goes in, such as a
   token for a host. Those stay where "Settings and secrets" in the structure
   skill puts them.
8. Each part that the app knows is checked when it is read. One that has the
   wrong shape counts as absent by itself, and the others stay. A name such
   as `__proto__` is never used as a key of an object the app works with.

### The file

1. It is `<public key>/private-memory.txt`, beside `profile.txt`. There is
   one, and each save replaces it. The tree does not grow.
2. It is a signed file with these headers and no other that the app writes:
   `nntp2`, `author`, `saved` and `type: application/x-nntp2-private-memory`.
   It has no `id`, no `version` and no `updated`. A profile must have
   `updated` once, so every app in use refuses a memory as a profile, and
   without `id` it is no item. `saved` is a time as "Times" in the format
   says, in UTC and with at most three digits of a second, and a reader
   refuses any other before it opens the memory.
3. Its body has the parts of a private item's body, in the same order:
   `commit`, `count`, `slots`, `salt`, `sealed`. `count` is 1, and the one
   slot is the author's. It is sealed to the encryption key that the app
   derives from the person's secret, and never to the `encrypt` header of a
   `profile.txt` on disk.
4. The keys are derived as for a private item, with these texts, each ASCII
   with nothing before, between or after it:

   | For | A private item | The memory |
   |-----|----------------|------------|
   | `commit` | `nntp2 private commit 1` | `nntp2 private memory commit 1` |
   | the slot key | `nntp2 private slot 1` | `nntp2 private memory slot 1` |
   | the post key | `nntp2 private post 1` | `nntp2 private memory post 1` |

   Where a private item uses its item key, the memory uses
   `<public key>/private-memory.txt`, then the value of the `saved` header,
   byte for byte as it is in the file, with nothing between. The public key
   is the `author`, which is also the directory.
5. The content key and the `salt` are new each time it is sealed, as for a
   private item, so no key encrypts two things. Nothing that keeps a content
   key from one seal to the next is used for the memory.
6. What `sealed` holds, once decrypted, is a 4-byte length, big-endian, then
   that many bytes of JSON in UTF-8, then zeros up to the next multiple of
   10,240 bytes: at least one step, and at most 100. A reader does not check
   that the padding is zeros. Its length then says roughly how much is
   remembered, in steps of 10,240 bytes.
7. A reader refuses a memory unless all of these hold, checked in this
   order, and opens it only then:
   1. The signature verifies under the person's own public key, over the
      bytes as they are. The `author` header of the file is not what it is
      checked against.
   2. The path is `<public key>/private-memory.txt`.
   3. `type` is the one above, and there is no `id`, `version` or `updated`.
   4. `sealed` is a tag and a whole number of steps, from 1 to 100.
   5. `count` is 1.
8. `index.json` does not list it. A reader other than its author ignores it,
   as "Content repositories" in the format says of any file it does not know,
   and the `nntp2` version does not change. An nntp2 from before this does not
   ignore it. It calls the file one that the format has no name for:
   1. For each connection who has published a memory it says "1 file in their
      tree fails verification", and shows their posts as before.
   2. It publishes nothing from a repository that has a memory in it, such as
      on the person's other computer, until it is updated.
   The user accepted that on 2026-12-27, and no version that only ignores the
   file goes out first.
   The outer `nntp2` header is also the version of what is inside. When the
   format moves on, the app opens the memory and seals it anew: it is not
   taken forward by rewriting headers, since `saved` is in both keys.
9. Each version that was published stays in the history of a git
   repository, as each version of anything published does. A key that leaks
   later opens all of them. That is accepted.

### When it is written

1. Whenever something in it changes, the app seals it and writes it to
   `me/`, and does not commit it. A fetch that brought something writes it,
   and so does a change of preference.
2. Only a publish commits it. Every publish seals it again, with a new
   content key and a new `salt`, and commits it before sending, whether or
   not anything in it changed. There is then one version for each publish,
   whatever happened in between, and someone outside cannot tell a publish
   that changed it from one that did not. `saved` must not tell either: a
   publish takes the first whole second that is not before the clock's time and
   is after the last one. Every other save takes the clock's time, or adds 1
   millisecond to the last one when that is not before it. Two publishes while
   the clock is behind then differ by one second after any number of changes up
   to 999. A memory that was already published with milliseconds has the fault
   once more: the first publish after the clock went back can still show a
   change. A wrong clock can also show that something changed: after a change
   while the clock was ahead, `saved` is more than a second later than the
   publish. That is accepted.
3. A commit of anything else leaves this file out. Saving a post commits the
   post and not the memory.
4. Every commit that holds it has the same message as any other publish
   would give, and says nothing of what changed.
5. A change to it never starts a publish, also when "at once" is chosen, and
   does not count as work that waits to be published. It goes with the next
   publish, whatever starts that. `repository publish` with nothing that waits
   commits and sends the memory alone, with `--json` and without, and says so.
   It says "Nothing to publish." only when the memory cannot go either.
6. There is no merging, because nntp2 has no notion of two computers
   changing one repository at once. While an app runs, it does not go back to
   a memory that was saved earlier than one it has opened: when the file in
   `me/` then has an earlier `saved`, the app keeps what it has, writes it
   again, and says so. A new process, such as a command or an app that was
   started again, has nothing to compare with and cannot notice. It takes the
   memory that is there, as a new set-up takes what the host gives. No note of
   the last publish is kept on the computer:
   [signed-index](../todo/signed-index.md) replaces that.
7. What the app does with a file depends on why it cannot use it:
   1. There is no file: it makes one.
   2. The file verifies and is in a newer `nntp2` version than the app
      knows: the app runs with an empty memory, writes nothing over the file,
      and says that nntp2 has to be updated.
   3. The file is signed by the person and does not open, or breaks a rule
      of "The file", or holds what is not a JSON object: the app says so and
      runs with what it opened before, or with an empty memory when it opened
      none. It replaces the file only after the person
      has agreed.
   4. The file is not signed by the person: the app does not open it, says so,
      and goes on as for one that does not open. It replaces the file only
      after the person has agreed, because someone who can write to the
      repository could otherwise have the app replace the memory with an empty
      one. It does not look for an earlier version in the history.
   None of these stops the app.

### Reading and changing it

1. The verbs are under a new thing, `memory`, as the
   [verbs skill](../../../.claude/skills/verbs/SKILL.md) says: `memory show`
   gives what is in it, and `memory set` changes one part.
2. `src/own/memory.ts` is the one place that opens, changes and seals it,
   inside the lock that every change to `me/` waits for. Nothing else reads
   the file.
3. The two ways of sealing are two fixed sets of constants inside
   `src/seal.ts`, each behind its own exported function. No caller passes a
   label, a size, a key or a salt. What `src/seal.ts` writes and accepts for
   a private item does not change.
4. The page asks the server for the preferences and changes them through
   `memory set`. `useStored` keeps its shape for the components that use it.
5. The browser still keeps a copy of the look and the two themes, so that
   the page can be drawn in the right colours before the server has
   answered. This is the one exception to the rule in the
   [keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md)
   that opened text is not written to a file, and it is allowed because a
   theme tells nobody anything. No other part is copied there. The memory is
   what counts when the two differ.
6. No log and no error holds a value given to `memory set`.
7. `stoppedGroups` and `setStopped` keep their names and read and write the
   memory.

### Moving what exists into it

1. The first time the app runs with no `private-memory.txt`, it makes one
   from what is there: the ids in `nntp2-stopped`, and no times for any
   connection.
2. The first time a page loads and the memory has no preferences, the page
   sends what the browser holds under the keys listed above, once.
3. `nntp2-stopped` is deleted after its ids are in the memory. The other
   keys in the browser are removed after they are sent.
4. A connection from before the memory has no times until its next fetch that
   brings something. `fetchedAt` in `ConnectionView` stays as it is in this plan.

## Steps

1. `src/seal.ts`: the second set of constants and its two functions, to seal
   and to open a memory, with the padding in steps. `test/private.test.ts`
   and the private post in `test/formats/1/` pass unchanged.
2. `src/memory.ts`: read and write the signed file, with the checks of item 7
   of "The file" in their order, and the checks of each part of the JSON.
   `forward` in `src/signed.ts` gets a third kind, so that a memory is never
   taken for a profile.
3. A `private-memory.txt` in `test/formats/1/`, signed with the key that the
   other files there use, and a test in `test/formats.test.ts` that it opens
   to a known JSON.
4. `src/own/memory.ts`: read, change and write the file in `me/`, the first
   making of it, the four cases of a file that cannot be used, and not going
   back to an earlier one.
5. Publishing: seal again and commit before sending, put the file in what a
   publish sends, also to a static host, and leave it out of every other
   commit.
6. `src/verbs/memory.ts` with `memory show` and `memory set`, and how they
   print in `src/cli.ts`.
7. `src/own/stopped.ts` reads and writes the memory, and moves the old file.
8. `src/connections.ts` records the two times for each connection whose
   fetch brought something.
9. `app/web/useStored.ts` and the hooks that use it read and change the
   memory, with the copy for the look, and send what the browser held once.
   The page asks before a file that does not open is replaced.
10. Scenario 54 in `docs/walkthrough.md` and `scripts/walkthrough.ts`.
11. The format, the README and the skills, as "Docs and skills" lists.

Steps 1 to 8 can merge before step 9, as a pull request of their own. They
are built that way, on two branches:

1. `private-memory` has steps 1 to 8, and item 1 of "Docs and skills", since
   the code and the format that describes it go together. The user has
   `memory show` and `memory set` with it, and the groups they stopped and the
   times of their fetches are in the memory.
2. `private-memory-app` has steps 9 to 11, the other items of "Docs and
   skills" and tests 17 and 20. Until it merges, the page keeps its
   preferences in the browser, the README has only the two commands, the
   skills do not describe the memory, and this plan stays in `ready/`.

## Tests

1. What is sealed opens with the author's key and gives the same JSON, and
   does not open with another key.
2. Sealing the same memory twice gives different bytes throughout the body.
3. The decrypted length is 10,240 bytes for an empty memory, and 20,480 once
   the JSON with its length passes 10,240. One that would need 101 steps is
   refused when it is sealed.
4. A part with an unknown name is still there after another part is changed.
5. A key derived for a private item does not open a memory, and the other
   way round.
6. The file in `test/formats/1/` opens to its known JSON, and `readProfile`
   and `readItem` each refuse it.
7. A memory that Brian signed and sealed to facetcounter-test's encryption
   key is not opened for facetcounter-test, and the file stays the same bytes,
   also after a publish, until facetcounter-test agrees to replace it.
8. Each of these is refused before anything is decrypted: a bad signature,
   another path, a wrong `type`, an `id`, a `version` or an `updated`
   header, a `sealed` that is no whole number of steps or more than 100, and
   a `count` of 2.
9. With no file the app makes one. With one in a newer `nntp2` version it
   writes nothing and says that nntp2 has to be updated. With one of the
   person's that does not open it runs empty, and the file on disk is the
   same bytes until the person agrees.
10. A part of the wrong shape counts as absent and the other parts are read.
    A connection named `__proto__` changes no object but its own entry.
11. After the app has opened a memory, a file with an earlier `saved` put in
    its place is not read, and the later one is written again.
12. A change to the memory makes no commit and starts no publish, with "at
    once" chosen as well, and the app does not say that anything waits to be
    published.
13. Saving a post after the memory changed commits the post and leaves the
    memory out of that commit.
14. A publish with nothing changed commits a memory that differs from the
    last in every part of its body, and sends it. Between two publishes the
    history has one version of the file, after any number of fetches.
15. Two fetches that brought something leave both times for that connection.
    One that brought nothing changes neither.
16. With `nntp2-stopped` holding two ids and no memory, the memory holds the
    two and the old file is gone.
17. A page with a look in the browser and none in the memory sends it once,
    and a second load sends nothing.
18. `index.json` does not list the file, and a connection that fetches the
    repository verifies it as before and shows nothing of the file.
19. `memory show` and `memory set` pass what `test/verbs.test.ts` asks of
    every verb, and no log holds a value given to `memory set`.
20. Scenario 54: facetcounter-test chooses a theme and stops reading a
    group, publishes, and sets nntp2 up again from the repository and the
    key in an empty directory. The theme is chosen and the group is still
    stopped.
21. With the clock an hour behind the last `saved`, the `saved` of two publishes
    differs by the same after 0, 1 and 7 changes between them.
22. No error repeats the text of a memory, or of a value given to `memory set`,
    also for `{"look":Bread}`, where the error of `JSON.parse` does.
23. Refused as well: a `sealed` of one step and a byte, one of two steps less a
    byte, a string that is not UTF-8, a `saved` with an offset, and one of four digits
    of a second or of 2,000.
    The private key cannot be exported.
24. A memory with `9999-12-31T23:59:59.999Z`, the last time there is, can be
    changed and published, and keeps that time and what it holds.

## Docs and skills

1. `docs/format.md`: a section "Private memory" beside "Profiles" with the
   table of texts, the key string and the checks in their order, the path
   under "Content repositories", the line in "What a reader must tolerate",
   and in "Verifying" and "Changing the format" what holds for a memory.
2. README: what the private memory holds and who can read it, under
   "Private posts" or beside it. What someone outside sees: that there is
   one, when each publish was, and roughly how much is remembered. That every
   published version stays in the history, and that on a fresh set-up the
   memory comes back as the host gives it.
3. The `structure` skill: items 9 and 10 of where state belongs, which name
   `nntp2-stopped` and say that a setting only the page follows stays in the
   browser.
4. The `commands` skill: what a publish seals and sends, and that no other
   commit holds the file.
5. The `keys-and-encryption` skill: the second thing that is sealed, how its
   keys differ, and the one exception for the look.
6. The `changing-the-format` skill: the file in `test/formats/1/`.
7. The `front-end` skill, where it names `useStored`.
8. `docs/walkthrough.md`: scenario 54 and its row.

## Done when

1. Scenario 54 passes: a theme and a stopped group come back from the
   repository and the key alone.
2. A publish with nothing changed sends a `private-memory.txt` that differs
   from the last one, by `nntp2 repository publish` with and without `--json`,
   and a fetch alone makes no commit.
3. `/crypto-review` has been run on the pull request, and what it found is
   fixed or written down as an issue. It was run on 2026-12-27, after the merge
   of #224 and not before it.
4. `npm run check` passes.

## Result

Built as designed, as two pull requests. #224 has steps 1 to 8 and the format.
The second has the page, scenario 54, the README and the skills.

`src/seal.ts`, `src/memory.ts` and `src/own/memory.ts` hold the file,
`src/verbs/memory.ts` the two verbs, and `src/brought.ts` whether a fetch
brought something. In the page, `useStored` reads and changes the preferences
through `useMemory` and `useChangePreferences` in `app/web/queries.ts`,
`app/web/useKept.ts` is what the browser still keeps, and
`app/web/MemoryQuestion.tsx` asks before a file that does not open is replaced.
What the plan left open, or what changed:

1. A read never writes. A file that is missing is made by the next change or
   publish.
2. A publish goes on without a memory that is newer, does not open or is not
   signed by the person, and leaves the file as it is.
3. Rule 2 of "When it is written" about `saved`, rule 7.4 there, the limit on
   `saved` in the format, what rule 6 says of a new process, and tests 21 to 24 come from the crypto review of #224. Rule 7.4 first said that a file that
   the person did not sign counts as missing and is replaced without asking, and
   rule 6 that the app never goes back to an earlier memory.
4. `.brought/` in the connections directory keeps what was noted of each copy,
   so that two fetches at once do not both count the same post.
5. The commands that nntp2 gives to bring a computer up to date first put the
   committed memory back, because git does not pull over a changed one. What it
   gained since the last publish is lost: `docs/issues/open/pull-loses-memory.md`.
6. The browser keeps choices that are made before the user is set up, and sends
   them once there is a memory with no preferences. When the memory has some,
   they are removed. With a memory that cannot be used only the look is taken
   from the browser: an old answer could turn off a question that the user
   turned on again.
7. "Not now" on the note that a connection moved stays in the browser. It
   goes by when a copy was fetched, which is about one computer. The plan does
   not list it.
8. What the browser holds for another identity, which is only whether "Publish"
   asks, is not sent and stays there until that identity opens the page.
9. The page reads the memory again before each change, because `memory set`
   takes all of the preferences. Two windows that change one at the same moment
   can still lose the earlier change.
10. The walkthrough was not run. Scenario 54 was, by itself, against
    repositories on one computer.
11. The crypto review of #227 changed four things, in the branch of
    [tab-update-marks](tab-update-marks.md). Every publish now writes a whole
    second, where rule 2 of "When it is written" first asked for one only when
    the clock is behind. The question before a file is replaced says why it
    cannot be used. A test covers a file that someone else signed in place of
    one that a running app has opened. Three texts promised too much.
