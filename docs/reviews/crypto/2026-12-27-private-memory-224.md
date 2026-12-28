# Cryptography review of pull request #224, the private memory

This record was made on 2026-12-28 from the report and the transcript of the
session. The record rule is newer than the review, so "Scope" was put together
afterwards: the files are those the session read, and which functions it read
in each was not kept. Paths in the report are as they were then: `plans/` and
`issues/` are now `docs/plans/` and `docs/issues/`.

## Scope

1. **What was reviewed:** `git diff 1462a39c0b461582483a5b5d8a850382e94ae0dc...a5222efb65276d2da8e37d4d283cc4f0394052be`,
   pull request #224, after it merged. Only what the pull request itself
   added, and not the merges of `main` in it.
2. **Files read:** `src/seal.ts`, `src/memory.ts`, `src/own/memory.ts`,
   `src/signed.ts`, `src/cli.ts`, `src/own/publish.ts`, `src/own/upload.ts`,
   `src/own/repository.ts`, `src/connections.ts`, `src/brought.ts`,
   `src/own/stopped.ts`, "Private memory" in `docs/format.md`, and
   `test/memory.test.ts`. In part: `src/keys.ts`, `src/private.ts`,
   `src/tree.ts`, `src/views.ts`, `src/profile.ts`, `src/git.ts`,
   `src/own/bytes.ts`, `src/own/write.ts`, `src/own/lock.ts`, `app/api.ts`
   and the tests `formats`, `keyfile`, `private`, `signing`,
   `privateposts`, `staticcomputers` and `staticpublish`.
3. **Left out:** `src/own/keyfile.ts`. The pages of the app. `npm run check`,
   the walkthrough and the app. Real hosts and Windows. The breaks did not run
   `privateposts`.
4. **Full or quick:** full. All nine questions.
5. **Checks broken:** 43, each alone, in copies. 35 were noticed. They ran
   against `memory` and `stopped`, and for `src/seal.ts`, `src/memory.ts` and
   `src/signed.ts` also `formats`, `private` and `signing`.
6. **When and with what:** 2026-12-27, `claude-opus-5-6`, no limit on time.

## Findings and their state

Seven findings: two high, five low.

| Finding | Level | State |
|---------|-------|-------|
| 1, after a restart an older memory is taken for the newest | High | Turned down: the user decided that only a running app notices. The README, the format and the plan say so since #227 |
| 2, `saved` can show how often the memory changed | High | Fixed in part in #227, and the rest with [tab-update-marks](../../plans/done/tab-update-marks.md), as finding 1 of [the review of #227](2026-12-27-private-memory-app-227.md) |
| 3, a file that is not signed empties the memory | Low | Fixed in #227 |
| 4, no test notices an error that repeats the text | Low | Fixed in #227 |
| 5, four checks with no test | Low | Fixed in #227 |
| 6, `saved` has no limit | Low | Fixed in #227 |
| 7, the README does not say what others see | Low | Fixed in #227 |

The report asks that finding 1 be kept out of the repository until its fix is
ready. It is here because the user decided not to fix it, and the README has
said what it allows since #227.

## The report as written

Reviewed on 2026-12-27, in the worktree `private-memory` at `a5222ef`, by a
session that did not write the code. No file in the worktree was changed.
Breaks and probes ran in copies outside it.

Seven findings: two high, five low. Both high ones have that level because the
crypto-review skill gives it to any promise that does not hold, and the format
makes both promises. Neither gives away the key or any text of a memory. The
encryption, the signature check and the order of the checks do what the format
says, in everything read and run here.

**Finding 1 can be used against a user by whoever can write to their
repository.** By rule 3 of "The report" in the skill, keep it out of plans,
commits and pull requests until its fix is ready.

"Ran" means that a probe or a break showed it. "Read" means that it comes from
the code alone.

### Findings

#### 1. High: after a restart, nntp2 takes an older memory for the newest

Ran.

1. **Where:** `src/own/memory.ts:80`, the map `opened`, and `find` at line 111.
   The promise is rule 3 of "Rules for the author's tools" in "Private memory",
   `docs/format.md:1362`: never go back to a memory with an earlier `saved` than
   one you opened.
2. **What goes wrong:** the only record of what was opened is in the running
   process. Each command is a new process, so no command ever notices, and the
   app forgets when it restarts.
3. **Shown by:** a user published a memory with the look `old`, then one with
   `new`. The older file was then committed at the host, and the user got it
   with `git pull --rebase`, the command that `repository test` tells them to
   run. The process that had opened `new` said `earlier` and kept it. A new
   `nntp2 memory show` gave `old`, exit code 0, with no warning.
4. **What it costs:** whoever can write at the host, or holds a sign-in to it,
   chooses which published memory the user goes back to. Groups the user
   stopped are read again. The next publish seals the old contents with a new
   `saved`, and from then on nothing shows what happened. They still cannot read
   a memory or make one.
5. **Recommend:** at each publish, note the `saved` that was published in git's
   own directory, by public key. It is no secret: it is in the file. In `find`,
   compare with that too. The later contents may be gone, so treat such a file
   as `broken` is treated: say so, and ask before it is written over. Note it at
   a publish and not at each save, because `pullCommands` puts back the
   committed file on purpose. Test it with a second process.
6. **Otherwise:** have the format and the README say that only a running app
   notices.

#### 2. High: `saved` can show whether the memory changed, and how often

Ran.

1. **Where:** `savedAfter`, `src/own/memory.ts:160`. The promise is rule 5 of
   the same list, `docs/format.md:1368`: nobody can tell from the file whether
   anything in it changed.
2. **What goes wrong:** when the last `saved` is ahead of the clock, each save
   gets the last one plus 1 millisecond. Every fetch that brought something and
   every new preference is a save, and a publish is one more. So the difference
   between two published `saved` headers is the number of changes plus one, in
   a header that anyone can read.
3. **Shown by:** a memory published with a `saved` one hour ahead, then a number
   of changes, then a publish:

   | Changes between the two publishes | Difference in `saved` |
   |-----------------------------------|-----------------------|
   | 0                                 | 1 ms                  |
   | 1                                 | 2 ms                  |
   | 7                                 | 8 ms                  |

4. **When it happens:** after a publish from a computer whose clock is fast, or
   when a clock was set back. It lasts until the clock passes that time: minutes
   for a small error, a year for a clock that was a year ahead. With clocks that
   agree, `saved` is the time of the publish and shows nothing more.
5. **Recommend:** let a publish round up, to the first whole second after the
   last `saved` when that is ahead of the clock, and let other saves keep adding
   1 millisecond. Two publishes then differ by one second, up to 999 changes.
   The format allows it, so no published file changes. Test that the difference
   is the same after 0 changes and after 7. The test "a later memory has a later
   time, also when the clock went back" pins the step of 1 for saves only.

#### 3. Low: a file that is not signed empties the memory, without asking

Ran.

1. **Where:** the `foreign` case, `src/own/memory.ts:131`, and `sealForPublish`
   at line 231.
2. **What goes wrong:** with `junk` in place of the file and a new process,
   `repository publish --yes` warned, then sealed and sent an empty memory. A
   file that the user signed and that is broken is only replaced once they
   agree. So someone at the host who cannot forge a memory can still have the
   user's own app replace it with an empty one.
3. **What limits it:** the plan decided this, in rule 7.4 of "When it is
   written", and the user is told. On a git host the older versions stay in the
   history. On a static host there is none.
4. **Recommend:** before counting it as missing, look for the newest version in
   the local history that the user signed, and offer that. Otherwise ask, as for
   `broken`. The note of finding 1 tells "there was one" from "there never was".

#### 4. Low: no test notices when an error repeats what the memory holds

Ran.

1. **Where:** `src/memory.ts:193` and `jsonOf`, `src/cli.ts:723`. Both are right
   today: they drop the message of `JSON.parse`.
2. **What goes wrong:** with that message passed on in either place, `memory`
   and `stopped` still pass, and for `src/memory.ts` so do `formats`, `private`
   and `signing`. The tests use `{"Bread`, for which Node says "Unterminated
   string in JSON at position 7", with none of the text. For `{"look":Bread}` it
   says `Unexpected token 'B', "{"look":Bread}" is not valid JSON`. That would
   put opened text in a warning and in the log of the app.
3. **Recommend:** add `{"look":Bread}` to the lists at `test/memory.test.ts:234`
   and in "memory set refuses what is no part or has the wrong shape".

#### 5. Low: four more checks can go without a test failing

Ran. The code is right in each.

1. **A whole number of steps**, `src/seal.ts:354`. The test "no whole number of
   steps", `test/memory.test.ts:197`, takes one byte off a memory of one step,
   which is refused for being less than a step. Use one of two steps less a
   byte, or one step and a byte.
2. **The private key cannot be extracted**, `src/seal.ts:95`. With `true` there,
   every file that was run passes, and no file in `test/` looks at
   `extractable`. This is older than the pull request, and the memory now rests
   on it too. Assert that `privateKey.extractable` is false.
3. **JSON in UTF-8**, `src/memory.ts:191`. A lone `0xff` is no JSON either way.
   Use a byte that is not UTF-8 inside a string.
4. **An error while opening becomes `InvalidFile`**, `src/memory.ts:181`. The
   test "More digits than a key can be made with", `test/memory.test.ts:228`,
   never gets there: its body was sealed under another `saved`, so the slot does
   not open and no post key is made. Finding 6 has the cause.

#### 6. Low: `saved` has no limit, and both ends of it fail

1. **A long one.** Read. The info of the post key holds `saved` as it is, and
   HKDF in Node takes at most 1,024 bytes of info, as the comment in `slotKey`
   says. The format allows any number of digits. A tool on a platform without
   that limit can write a memory that nntp2 cannot open. The slot key hashes the
   same text for that reason, and the post key does not.
2. **The last one.** Ran. With `saved: 9999-12-31T23:59:59.999Z`, every change
   and every publish throws `"saved" is not an RFC 3339 time`, and agreeing to
   replace the file does not help. Only the user's own key can sign one, so it
   takes a very wrong clock.
3. **Recommend:** write in the format that `saved` is UTC with at most three
   digits of a second, and refuse any other before opening. nntp2 has never
   written another, so nothing that was published breaks. That is cheapest now.

#### 7. Low: the README does not say what others see of a memory

Read.

1. **Where:** `README.md`. It names the file, the source files and the two
   commands, and says no more.
2. **What goes wrong:** since the merge every publish sends a memory, for good.
   Item 2 of "Docs and skills" in the plan promises what an onlooker sees, that
   every version stays in the history, and that the memory comes back as the
   host gives it. The plan leaves that to the next branch, so people publish
   memories before it is there. `ONLY_MEMORY`, `src/cli.ts:910`, says "Nobody
   else can open it", with nothing about a key that leaks.
3. **Recommend:** put that one paragraph in the README before the next release,
   without waiting for the page.

### The findings of the crypto review of the plan

| Finding | Does the merged code meet it? |
|---------|-------------------------------|
| 1, a host shows every change | **In part.** One version for each publish, sealed anew each time, also of the profile alone. Leaving either out is noticed. `saved` still counts the changes when the clock is behind: finding 2 above. |
| 2, signed by the user | **Yes.** `signedBy` in `src/signed.ts:88` takes the user's key and not the header. Dropping it, or using the header, is noticed. |
| 3, one that does not open is emptied | **Yes** for the cases it named: a newer version is left alone, and a broken one is replaced only once they agree. The case of one that is not signed is finding 3 above. |
| 4, a file in `test/formats/` | **Yes.** `test/formats/1/<key>/private-memory.txt`. It notices a change of the `commit` or post label, and the unit tests one of the slot label. |
| 5, labels and key string written out | **Yes,** in the format, and the code matches byte for byte. |
| 6, told from a profile by accident | **Yes.** `saved` in place of `updated`, and a third kind in `forward`. The test now fails without it, which the adversarial review found it did not. |
| 7, how `src/seal.ts` changes | **Yes.** Two fixed `Kind`s. No caller gives a label, a size, a key or a salt, and `openMemory` does not give out `again`. |
| 8, the commit message | **Yes.** `Publish <time>`, as any other. |
| 9, bounds before decrypting | **Yes,** 1 to 100 steps. One of the three bounds has no test: finding 5.1 above. The README part is not done: finding 7. |
| 10, an older memory | **In part.** Only within one running process: finding 1 above. The README part is not done. |
| 11, where opened text goes | **Yes** in this branch. No error or output seen held a value, though no test would notice one: finding 4. The copy of the look is in the next branch. |
| 12, the JSON is checked | **Yes.** Each part by itself, and `__proto__` is only ever an own member. |
| 13, an upgrade | **Yes** by design: every write makes a new file in the newest version. It cannot be tested with one version. |

Eleven are met and two are met in part.

### The questions

#### 1. Signatures

1. **Exact bytes, and first: yes.** `checkMemory` calls `signedBy` before it
   parses a header. The tests count calls of `decapsulateBits` and `decrypt`,
   and find none for a file that is refused.
2. **For another purpose: no.** `readItem` and `readProfile` both refuse the
   fixture. A memory refuses an `id`, a `version` and an `updated`, and each of
   the three has a test.
3. **Author and time covered: yes.** They are signed, and are in both keys. It
   has no id and no version.

#### 2. Keys

1. **Where from: yes, each is known.** The encryption key comes from the secret,
   and `sealMemory` takes an `Identity`, so no profile can give it another. The
   content key and the salt are random.
2. **One use each: yes** for the AES keys. The user's key pair now opens two
   kinds of thing, told apart by label: a question for a person, below.
3. **Own labels: yes.** They differ from an item's at the 15th byte.
4. **Can two inputs join: no.** The label ends in `1`, the public key is 64
   characters, the name is fixed and `saved` is last. The slot key takes a hash
   of the path and `saved`, then 1,120 bytes, then 1,216. Both of those are of
   fixed length, so only one split is possible.

#### 3. Encryption

1. **One text for each key: yes.** `sealTo` makes a new content key and salt
   each time. Fixing either is noticed.
2. **Do all readers see the same: does not apply.** There is one, the author.

#### 4. Randomness

Yes. `crypto.getRandomValues` and the encapsulation, all inside `src/seal.ts`.
No exported function takes a key, a salt or a nonce for sealing.

#### 5. Other people's keys

A memory uses none from a profile. One that Brian signed, sealed to the user's
own key, is refused before it is opened. With the key file of someone else,
`identityOf` refuses in the verbs, and `startOwnMemory` finds no profile and
does nothing (read).

#### 6. Bad input

Yes. Cut short, too long, a header twice, a count of 0 and of 2, another path,
and what is not JSON are refused with `InvalidFile`. A link is not followed. A
connection's memory is never read, so it cannot stop a feed. The limits of
`saved` are finding 6.

#### 7. The secret

1. The private key is imported as not extractable: finding 5.2.
2. Opened text goes to memory, to the output of `memory show`, and to the page
   through the API, which checks the host and the origin. It goes to no file.
   The temporary file of `replaceFile` holds sealed bytes only.
3. `.brought` in the connections directory holds paths and hashes of what others
   published, and not when anything was fetched.
4. `nntp2-stopped`, which was plain text, is deleted once its ids are in the
   memory, and a test notices if not.
5. A value typed after `memory set` is in the history of the user's shell, as
   any argument is.

#### 8. What shows

That there is a memory, when each publish was, and its size in steps. Also that
a file did not change, when nntp2 leaves a broken or a newer one as it is.
Finding 2 is where more shows than is promised.

#### 9. For good

The path, the `type`, the three labels, the key string, the layout, the step of
10,240 bytes and the 4-byte length. The fixture pins all but the step, which the
padding test pins.

### Compared with what is published

1. **HKDF:** RFC 5869 with SHA-256. An empty salt for the slot key and a random
   one for the post key. No difference.
2. **AES-256-GCM:** NIST SP 800-38D asks that a nonce never repeats under a key.
   Here it is always zeros, and each key is used once.
3. **The whole:** closest to single-shot HPKE in base mode, RFC 9180. It differs
   in the key schedule, the slot and the commitment.
4. **The commitment:** plain SHA-256 beside keys made with HKDF. A sealed file
   uses HKDF for both, which the comment on `commitToFile` ties to Albertini and
   others, USENIX Security 2022. The memory follows the item and not the file.

### Needs a person who knows cryptography

1. **The five questions in `plans/reviews/private-memory-review.md` all stay
   open.** The code settles none. The first, whether to seal to oneself through
   a KEM at all, is now dearer: memories are being published.
2. **The commitment.** Whether the plain SHA-256 matters here. The only reader is
   the author, so this review found nobody whom it would protect. A person
   should confirm that it takes nothing away either.

### What was reviewed

1. What the pull request added, in the files that were named, with
   `src/own/stopped.ts`, `src/own/bytes.ts`, `src/own/write.ts` and `src/tree.ts`
   where they touch the memory.
2. **Breaks:** 43 different ones, each alone. 35 were noticed. Six of the other
   eight are findings 4 and 5. Two change nothing: a count of 0 has no slot to
   open, and `openMemory` checks the sizes again before it decrypts.
3. **What each break ran against:** `memory` and `stopped`, and for `src/seal.ts`,
   `src/memory.ts` and `src/signed.ts` also `formats`, `private` and `signing`.
   Not the whole suite. For finding 4, no test elsewhere names the message of
   `jsonOf`.
4. **Unbroken:** `memory`, `formats`, `private`, `signing`, `stopped` and
   `staticcomputers` pass, 109 tests.
5. **Not checked:** `npm run check`, the walkthrough and the app, as asked. The
   breaks did not run `privateposts`, which the skill names. Real hosts and
   Windows. Whether `MLKEM768-X25519` in Node is a published construction, which
   is question 1 of private-posts-review.

### The threat model

1. **Anyone**, who reads every public repository with its history, for ever.
   They may learn that there is a memory, when each publish was and its size in
   steps. Finding 2 gives them more.
2. **Whoever serves the repository, or can write to it.** They cannot read a
   memory or make one. They can give an older one or none. Findings 1 and 3.
3. **Someone with their own good key**, who seals to the user's public one.
   Refused by the signature.
4. **A reader, and an author in bad faith.** Do not apply: the author is the only
   reader.
5. **Someone with a bad encryption key.** Does not apply: none is used.
6. **Another computer of the user's,** older, newer, or with a wrong clock. No
   attacker, and the likeliest cause of findings 2 and 6.

Someone with the user's computer has the key file, and nothing is promised
against them. A key that leaks opens every version ever published.

### What would have gone into the repository

Nothing was written there. Once the user has chosen:

1. An issue in `issues/open/` for each of findings 2 to 7 that is not fixed at
   once. Finding 1 only when its fix is ready.
2. In `plans/reviews/private-memory-review.md`, the question about the
   commitment.
3. In `docs/format.md`, "Private memory", the limit on `saved` of finding 6.
4. In `plans/ready/private-memory.md`, that item 3 of "Done when" was run on
   2026-12-27, after the merge and not before it, as its "Design" had asked.
